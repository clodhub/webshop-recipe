#!/usr/bin/env python3
"""Writes classes/site-host-class/site-host.json."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import BOOLEAN, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "site-host-class"
SLUG = {"type": "string", "pattern": "^[a-z][a-z0-9-]{0,63}$"}
ADDRESS = {"type": "string", "pattern": "^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[A-Za-z0-9_/-]*)?$",
           "description": "The shop's public address, such as https://shop.example.com; a site may live under a path."}
VARIABLE = {"type": "string", "pattern": "^[A-Z][A-Z0-9_]{0,63}$"}
HEADERS = {"type": "array", "items": {"type": "object", "properties": {"key": TEXT, "value": TEXT}, "required": ["key", "value"], "additionalProperties": False}}

schemas = {
    "Provider": {**SLUG, "description": "Where the shop runs: one of providers(), which are the component's suitability profile ids. The "
                                       "recipe's hosting job writes the selected profile's id into the provider setting."},
    "SiteHostSettings": {"type": "object", "properties": {
        "provider": ref("Provider"), "siteAddress": ADDRESS,
        "accountReference": {"oneOf": [SLUG, {"type": "null"}], "description": "The provider's team or account slug; the setting none is null."},
        "port": {"type": "integer", "minimum": 1, "maximum": 65535, "description": "The port next start listens on, on the owner's machine."}},
        "required": ["provider", "siteAddress", "accountReference"], "additionalProperties": True},
    "RawSettings": {"type": "object", "additionalProperties": True,
                    "description": "Settings as values or as the text clod renders into the settings template; a missing value, or one "
                                   "still in its {{name}} form, takes the default."},
    "Declaration": {"type": "object", "properties": {"name": VARIABLE, "secret": BOOLEAN, "required": BOOLEAN, "description": TEXT},
                    "required": ["name", "secret", "required", "description"], "additionalProperties": False,
                    "description": "An environment variable the application reads; values never pass through this interface."},
    "EnvironmentCheck": {"type": "object", "properties": {"ok": BOOLEAN, "missing": {"type": "array", "items": VARIABLE}},
                         "required": ["ok", "missing"], "additionalProperties": False},
    "DeployOptions": {"type": "object", "properties": {
        "siteAddress": ADDRESS, "accountReference": {"oneOf": [SLUG, {"type": "null"}]},
        "port": {"type": "integer", "minimum": 1, "maximum": 65535},
        "project": {"type": "string", "pattern": "^[a-z0-9][a-z0-9-]{0,62}$", "description": "The provider's project name; derived from the address when absent."},
        "variables": {"type": "array", "items": VARIABLE, "description": "The names of the variables the deployment must set."}},
        "additionalProperties": False, "description": "Values that replace the installed settings."},
    "DeployStep": {"type": "object", "properties": {
        "description": TEXT, "command": {"type": "array", "items": TEXT, "description": "The argument list to run; empty for a step done by hand."}},
        "required": ["description", "command"], "additionalProperties": False},
}

errors = {
    "InvalidSettings": (-32070, "RangeError: a provider this component does not offer, an address, account, port, project or variable name "
                                "not of its form"),
}

methods = [
    method("providers", "The providers this component can deploy to, in the order of its suitability profiles.", [],
           {"type": "array", "items": ref("Provider"), "minItems": 1}, result_name="providers"),
    method("securityHeaders", "The response headers for every path: X-Frame-Options DENY, X-Content-Type-Options nosniff, Referrer-Policy "
           "strict-origin-when-cross-origin, and Strict-Transport-Security (two years, subdomains included) when the address is https.",
           [param("siteAddress", ADDRESS, required=False)], HEADERS, ("InvalidSettings",), result_name="headers"),
    method("nextConfig", "The application's next.config with poweredByHeader false and the security headers on every path, before the "
           "application's own header rules, so a rule of its own overrides a header of the same name on its paths.",
           [param("base", {"type": "object"}, required=False),
            param("options", {"type": "object", "properties": {"siteAddress": ADDRESS}, "additionalProperties": False}, required=False)],
           {"type": "object", "properties": {"poweredByHeader": {"const": False}}, "required": ["poweredByHeader"]}, ("InvalidSettings",), result_name="config"),
    method("checkEnvironment", "Which required variables are unset or blank in the environment (the server's by default), in declaration order.",
           [param("declarations", {"type": "array", "items": ref("Declaration")}),
            param("env", {"type": "object", "additionalProperties": {"type": "string"}}, required=False)],
           ref("EnvironmentCheck"), ("InvalidSettings",), result_name="check"),
    method("deploySteps", "What to run, in order, to put the shop online with the provider, from installing to the health check at "
           "<siteAddress>/api/health. Commands never hold secret values; a hosting provider needs the shop's public address, not localhost.",
           [param("provider", ref("Provider")), param("options", ref("DeployOptions"), required=False)],
           {"type": "array", "items": ref("DeployStep"), "minItems": 1}, ("InvalidSettings",), result_name="steps"),
    method("providerNotes", "What the provider costs and limits, and what happens at the limits, as read from the provider's pages, with "
           "their addresses.", [param("provider", ref("Provider"))], TEXT, ("InvalidSettings",), result_name="notes"),
    method("health", "The response of the shop's /api/health route: 200 with {\"ok\": true}, never cached.", [],
           {"description": "A Fetch API Response."}, result_name="response"),
    method("settingsFrom", "Converts and checks the settings; unset and unrendered values take the defaults (DEFAULT_SETTINGS).",
           [param("raw", ref("RawSettings"))], ref("SiteHostSettings"), ("InvalidSettings",), result_name="settings"),
    method("installedSettings", "The settings clod rendered at install, converted by settingsFrom.", [], ref("SiteHostSettings"),
           ("InvalidSettings",), result_name="settings"),
]

doc = document("com.clodhub/site-host", "Where and how the shop's Next.js application runs: on the owner's machine behind a TLS proxy, or on a "
               "hosting provider. Gives the security headers and next.config, checks the environment before a deployment, lists the "
               "deployment steps for each provider and states their costs and limits. Server only.",
               {"server": "server/index.ts"}, methods, schemas, errors, version="1.1.0")
write(doc, CLASS / "site-host.json")
print("wrote", CLASS / "site-host.json")
