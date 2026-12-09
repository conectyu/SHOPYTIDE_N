"""Small routing layer on Flask.

Handlers declare what they need in their signature, and `Router` resolves it per request:
  - `request: Request`              -> wrapper around flask.request
  - `x = Depends(fn)`               -> fn() resolved the same way (auth, admin guard…)
  - `body: SomePydanticModel`       -> JSON body validated by Pydantic (422 on error)
  - `body: dict`                    -> raw JSON body
  - path params `{id}`              -> converted to the annotated type
  - any other parameter             -> query-string value (typed; default if absent)
Return a dict/list/Pydantic model (serialised through `response_model` when given) or a flask Response.
"""
import inspect
import json
import types
import typing
from typing import Any, Callable, Optional

import flask
from pydantic import BaseModel, TypeAdapter, ValidationError
from pydantic_core import to_jsonable_python


class HTTPException(Exception):
    def __init__(self, status_code: int, detail: Any = None):
        super().__init__(detail)
        self.status_code, self.detail = status_code, detail if detail is not None else _REASONS.get(status_code, "Error")


_REASONS = {400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 409: "Conflict", 422: "Unprocessable Entity"}


class _Depends:
    def __init__(self, fn: Callable):
        self.fn = fn


def Depends(fn: Callable) -> Any:  # noqa: N802 — mirrors the familiar spelling
    return _Depends(fn)


class _Client:
    def __init__(self, host: str):
        self.host = host


class Request:
    """Thin view of the current flask.request."""

    @property
    def _r(self):
        return flask.request

    @property
    def headers(self):
        return self._r.headers

    @property
    def cookies(self):
        return self._r.cookies

    @property
    def method(self):
        return self._r.method

    @property
    def query_params(self):
        return self._r.args

    @property
    def client(self):
        return _Client(self._r.remote_addr or "")

    def body(self) -> bytes:
        return self._r.get_data()

    def form(self) -> dict:
        return self._r.form.to_dict()


def Response(content: Any = b"", status_code: int = 200, media_type: Optional[str] = None, headers: Optional[dict] = None) -> flask.Response:  # noqa: N802
    return flask.Response(content, status=status_code, mimetype=media_type, headers=headers)


def StreamingResponse(content: Any, media_type: Optional[str] = None, headers: Optional[dict] = None) -> flask.Response:  # noqa: N802
    data = content.getvalue() if hasattr(content, "getvalue") else b"".join(c if isinstance(c, bytes) else str(c).encode() for c in content)
    return flask.Response(data, mimetype=media_type, headers=headers)


def RedirectResponse(url: str, status_code: int = 303) -> flask.Response:  # noqa: N802
    return flask.redirect(url, code=status_code)


def json_response(data: Any, status: int = 200) -> flask.Response:
    return flask.Response(json.dumps(to_jsonable_python(data), ensure_ascii=False), status=status, mimetype="application/json")


def _unwrap_optional(tp):
    if typing.get_origin(tp) in (typing.Union, types.UnionType):
        args = [a for a in typing.get_args(tp) if a is not type(None)]
        return args[0] if len(args) == 1 else str
    return tp


def _coerce(raw: str, tp):
    tp = _unwrap_optional(tp)
    if tp is bool:
        return raw.lower() in ("1", "true", "yes", "on")
    if tp in (int, float):
        return tp(raw)
    return raw


def _is_model(tp) -> bool:
    return inspect.isclass(tp) and issubclass(tp, BaseModel)


def _resolve(fn: Callable, path_args: dict, cache: dict):
    hints = typing.get_type_hints(fn)
    kwargs = {}
    for name, p in inspect.signature(fn).parameters.items():
        tp = hints.get(name, str)
        if isinstance(p.default, _Depends):
            dep = p.default.fn
            if dep not in cache:
                cache[dep] = dep(**_resolve(dep, path_args, cache))
            kwargs[name] = cache[dep]
        elif tp is Request:
            kwargs[name] = Request()
        elif _is_model(_unwrap_optional(tp)):
            try:
                kwargs[name] = _unwrap_optional(tp).model_validate(flask.request.get_json(silent=True) or {})
            except ValidationError as e:
                raise HTTPException(422, e.errors(include_url=False, include_context=False, include_input=False))
        elif tp is dict or typing.get_origin(tp) is dict:
            kwargs[name] = flask.request.get_json(silent=True) or {}
        elif name in path_args:
            kwargs[name] = _coerce(path_args[name], tp)
        elif name in flask.request.args:
            try:
                kwargs[name] = _coerce(flask.request.args[name], tp)
            except ValueError:
                raise HTTPException(422, [{"loc": ["query", name], "msg": "Invalid value", "type": "value_error"}])
        elif p.default is not inspect.Parameter.empty:
            kwargs[name] = p.default
        else:
            raise HTTPException(422, [{"loc": ["query", name], "msg": "Field required", "type": "missing"}])
    return kwargs


class Router:
    """Collects routes (optionally under a prefix) and registers them on a Flask app."""

    def __init__(self, prefix: str = "", dependencies: Optional[list] = None):
        self.prefix = prefix
        self.dependencies = [d.fn for d in (dependencies or [])]  # run before every route (e.g. admin guard)
        self.routes: list[tuple[str, list[str], Callable, Any, list]] = []

    def api_route(self, path: str, methods: list[str], response_model: Any = None):
        def deco(fn):
            self.routes.append((self.prefix + path, methods, fn, response_model, list(self.dependencies)))
            return fn
        return deco

    def get(self, path, response_model=None):
        return self.api_route(path, ["GET"], response_model)

    def post(self, path, response_model=None):
        return self.api_route(path, ["POST"], response_model)

    def put(self, path, response_model=None):
        return self.api_route(path, ["PUT"], response_model)

    def patch(self, path, response_model=None):
        return self.api_route(path, ["PATCH"], response_model)

    def delete(self, path, response_model=None):
        return self.api_route(path, ["DELETE"], response_model)

    def include_router(self, other: "Router"):
        self.routes += [(self.prefix + p, m, f, r, self.dependencies + d) for p, m, f, r, d in other.routes]

    def register(self, app: flask.Flask):
        for path, methods, fn, response_model, deps in self.routes:
            rule = path.replace("{path:path}", "<path:path>")
            for seg in [s for s in rule.split("/") if "{" in s]:
                rule = rule.replace(seg, seg.replace("{", "<").replace("}", ">"))
            app.add_url_rule(rule or "/", endpoint=f"{fn.__module__}.{fn.__name__}.{'-'.join(methods)}",
                             view_func=_view(fn, response_model, deps), methods=methods, strict_slashes=False)


def _view(fn: Callable, response_model: Any, deps: list):
    adapter = TypeAdapter(response_model) if response_model is not None else None

    def view(**path_args):
        cache: dict = {}
        for dep in deps:
            if dep not in cache:
                cache[dep] = dep(**_resolve(dep, path_args, cache))
        result = fn(**_resolve(fn, path_args, cache))
        if isinstance(result, flask.Response):
            return result
        if adapter is not None:
            result = adapter.dump_python(adapter.validate_python(result), mode="json")
        return json_response(result)
    view.__name__ = fn.__name__
    return view
