"""Write OpenRPC 1.3.2 interface documents for the web shop's classes from short Python descriptions.

    from openrpc import document, method, param, ref, write
    doc = document("com.clodhub/money", "Amounts in minor units ...", {"web": "web/index.ts", "server": "server/index.ts"},
                   methods=[method("formatMoney", "...", [param("amount", {"type": "integer"})], {"type": "string"}, tags=("web", "server"))],
                   schemas={...}, errors={"BadCurrency": (-32001, "currency is not an ISO 4217 code")})
    write(doc, "classes/money-class/money.json")

A method lists the TypeScript entry modules that export it (`tags=("web", "server")`). `document` tags it `typescript` when every
TypeScript entry module of the interface exports it (the checker verifies those exports), else with its one platform (as web-host
does). A member of a returned object is `<Type>.<member>`; its first segment must be exported (a type is enough). Types are JSON
Schema 2020-12 under components.schemas; `ref("Name")` points at one.
"""
import json
from pathlib import Path

# Our classes are folders of the workspace's classes/; a class folder ClodHub's tools/library.json lists is never written.
WORKSPACE = Path(__file__).resolve().parents[3]
CLASSES = WORKSPACE / "classes"
CLODHUB_CLASSES = set(json.loads((WORKSPACE / "tools" / "library.json").read_text(encoding="utf-8"))["classes"])


def ref(name, description=None):
    value = {"$ref": f"#/components/schemas/{name}"}
    if description:
        value["description"] = description
    return value


def param(name, schema, required=True, description=None):
    value = {"name": name, "required": required, "schema": schema}
    if description:
        value["description"] = description
    return value


def method(name, description, params, result, errors=(), tags=("server",), result_name="result"):
    value = {"name": name, "description": description, "paramStructure": "by-position", "params": list(params),
             "result": {"name": result_name, "schema": result}, "tags": [{"name": tag} for tag in tags]}
    if errors:
        value["errors"] = [{"$ref": f"#/components/errors/{error}"} for error in errors]
    return value


SCRIPT_PLATFORMS = ("web", "server", "desktop")


def document(title, description, modules, methods, schemas=None, errors=None, version="1.0.0"):
    scripts = {platform for platform in modules if platform in SCRIPT_PLATFORMS}
    for item in methods:
        platforms = {tag["name"] for tag in item["tags"]}
        if scripts and scripts <= platforms:
            item["tags"] = [{"name": "typescript"}] + [tag for tag in item["tags"] if tag["name"] not in SCRIPT_PLATFORMS]
    components = {"schemas": schemas or {}}
    if errors:
        components["errors"] = {name: {"code": code, "message": message} for name, (code, message) in errors.items()}
    return {"openrpc": "1.3.2", "info": {"title": title, "version": version, "description": description},
            "methods": methods, "components": components, "x-clodhub-modules": modules}


def write(doc, path):
    target = Path(path).resolve()
    if target.parent.name in CLODHUB_CLASSES:
        raise SystemExit(f"refusing to write {target}: {target.parent.name} is ClodHub's class (tools/library.json)")
    target.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


# Common shapes
TEXT = {"type": "string"}
INTEGER = {"type": "integer"}
BOOLEAN = {"type": "boolean"}
DATE = {"type": "string", "format": "date-time", "description": "A JavaScript Date; shown here as its ISO 8601 text."}
LOCAL_TEXT = {"type": "object", "description": "Text by language code.", "additionalProperties": {"type": "string"}}
MONEY = {"type": "integer", "description": "An amount in the currency's minor unit (cents for EUR)."}
ANY = {}


def result_union(ok_schema, codes):
    """{ok: true, ...} | {ok: false, code: one of codes}."""
    return {"oneOf": [ok_schema, {"type": "object", "properties": {"ok": {"const": False}, "code": {"enum": list(codes)}},
                                  "required": ["ok", "code"]}]}


def ok(properties=None, required=()):
    props = {"ok": {"const": True}}
    props.update(properties or {})
    return {"type": "object", "properties": props, "required": ["ok", *required]}
