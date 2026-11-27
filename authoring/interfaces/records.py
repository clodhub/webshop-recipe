#!/usr/bin/env python3
"""Writes classes/records-class/records.json and records-line.schema.json."""
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, BOOLEAN, INTEGER, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "records-class"
ID = {"type": "string", "pattern": "^.+$", "description": "A document id: 24 lowercase hexadecimal characters when the store generates it."}
NAME = {"type": "string", "pattern": "^[A-Za-z][A-Za-z0-9_-]{0,63}$"}

schemas = {
    "Doc": {"type": "object", "properties": {"_id": ID}, "required": ["_id"], "additionalProperties": True,
            "description": "A stored document. Values are objects, arrays, text, finite numbers, booleans, null and dates; a field "
                           "whose value is undefined is not stored and an undefined array item becomes null. A field name is not "
                           "empty, does not start with $, holds no dot and no NUL character, and is not __proto__. A store may "
                           "refuse a document over 16 MB or nested deeper than 50 levels. Fields written in one value keep their "
                           "order; the order of the fields an update or an upsert adds is not fixed."},
    "Filter": {"type": "object", "additionalProperties": True,
               "description": "Field equality (dotted paths; a field holding an array matches when it or any element matches; null "
                              "matches null and a missing field), the operators $eq $ne $gt $gte $lt $lte $in $nin $exists, and "
                              "top-level $or and $and. $ne and $nin match a missing field. Equality with an object needs the same "
                              "fields in the same order. Comparisons apply between two numbers, two texts (in the order of their "
                              "characters' code points) or two dates, and with any other value match nothing. Every value in a "
                              "filter is one a document could hold, and a condition whose value is undefined is refused. The whole "
                              "filter is checked before any document is read."},
    "Update": {"type": "object", "properties": {
        "$set": {"type": "object", "additionalProperties": True}, "$unset": {"type": "object", "additionalProperties": True},
        "$inc": {"type": "object", "additionalProperties": {"type": "number"}}},
        "additionalProperties": False, "minProperties": 1,
        "description": "One or more of $set, $unset and $inc (a missing field counts as 0). A dotted path creates the objects missing "
                       "on its way and is refused through any other value, null included; a position past the end of an array "
                       "fills the gap with null. A $set of undefined removes the field. A field changes once per update, and a "
                       "field and a field inside it count as one; _id never changes."},
    "Sort": {"type": "object", "additionalProperties": {"enum": [1, -1]},
             "description": "Ascending (1) or descending (-1) per field. Missing and null come first ascending, then numbers, texts "
                            "(by code point), objects, booleans (false first) and dates. Not fixed: the order of documents that "
                            "sort equal, of objects among themselves, and of documents whose sort field holds an array or is reached "
                            "through one. End a sort with _id when the order must be the same every time."},
    "FindOptions": {"type": "object", "properties": {
        "sort": ref("Sort"), "skip": {"type": "integer", "minimum": 0}, "limit": {"type": "integer", "minimum": 0, "description": "0 is no limit."},
        "projection": {"type": "object", "additionalProperties": {"enum": [0, 1]},
                       "description": "Top-level fields to include (1, with _id unless _id is 0) or to exclude (0); { _id: 1 } "
                                      "alone gives only _id."}},
        "additionalProperties": False},
    "UpdateOptions": {"type": "object", "properties": {"upsert": BOOLEAN}, "additionalProperties": False},
    "FindOneAndUpdateOptions": {"type": "object", "properties": {
        "returnDocument": {"enum": ["before", "after"], "default": "before"}, "upsert": BOOLEAN, "sort": ref("Sort")},
        "additionalProperties": False},
    "IndexSpec": {"type": "object", "properties": {
        "key": {"type": "object", "additionalProperties": {"enum": [1, -1]}, "minProperties": 1},
        "unique": BOOLEAN, "sparse": BOOLEAN,
        "expireAfterSeconds": {"type": "integer", "minimum": 0, "maximum": 2147483647,
                               "description": "On a one-field index of dates: documents whose date is older are removed. Stores may "
                                              "remove them up to a minute late, so callers check expiry dates themselves."}},
        "required": ["key"], "additionalProperties": False,
        "description": "An index is its key: fields in order with their directions. A unique index refuses a second document with the "
                       "same key values, a missing field counting as null; a sparse index leaves out a document that has none of "
                       "its fields. A unique index applies to fields with single values: on a field that holds arrays, which "
                       "documents it refuses is not fixed."},
    "UpdateResult": {"type": "object", "properties": {"matchedCount": INTEGER, "modifiedCount": INTEGER,
                                                      "upsertedId": {"oneOf": [ID, {"type": "null"}]}},
                     "required": ["matchedCount", "modifiedCount", "upsertedId"], "additionalProperties": False},
    "ImportResult": {"type": "object", "properties": {"collections": INTEGER, "records": INTEGER},
                     "required": ["collections", "records"], "additionalProperties": False},
    "OpenOptions": {"type": "object", "properties": {
        "env": {"type": "object", "additionalProperties": {"type": "string"},
                "description": "Environment variables to read secrets from; the server's environment by default."},
        "driver": {"description": "Given by checks: an object whose db(name) returns a database with the MongoDB Node driver's "
                                  "collection methods. A store that keeps documents itself ignores it."},
        "directory": {"oneOf": [TEXT, {"type": "null"}], "description": "Where a store that writes files keeps them; null keeps nothing on disk."},
        "now": {"description": "A function returning the current Date, for expiry and generated ids."},
        "settings": {"type": "object", "description": "Settings that replace the installed ones, such as database."}},
        "additionalProperties": False},
    "Records": {"type": "object", "description": "An open store. Documents are copied on the way in and out: callers never share objects with it.",
                "properties": {"kind": {"type": "string", "description": "Which store: memory or mongodb."}}, "required": ["kind"]},
    "Collection": {"type": "object", "description": "One named collection of documents."},
    "RecordsErrorCode": {"enum": ["duplicate-key", "invalid-filter", "invalid-update", "invalid-document", "invalid-name", "not-configured", "unavailable"]},
}

errors = {
    "DuplicateKey": (-32010, "RecordsError duplicate-key: a document with that _id or unique index key exists"),
    "InvalidFilter": (-32011, "RecordsError invalid-filter: a filter, sort, projection or index the subset does not allow"),
    "InvalidUpdate": (-32012, "RecordsError invalid-update: an update the subset does not allow"),
    "InvalidDocument": (-32013, "RecordsError invalid-document: a value or field name that cannot be stored"),
    "InvalidName": (-32014, "RecordsError invalid-name: a collection name outside [A-Za-z][A-Za-z0-9_-]{0,63}"),
    "NotConfigured": (-32015, "RecordsError not-configured: the store has no address or credentials"),
    "Unavailable": (-32016, "RecordsError unavailable: the store cannot be reached or is closed"),
}

FILTER = param("filter", ref("Filter"), required=False)
methods = [
    method("openRecords", "Opens the store with the installed settings (or `options.settings`). Every call in one process shares one store per database.",
           [param("options", ref("OpenOptions"), required=False)], ref("Records"), ("NotConfigured", "Unavailable"), result_name="records"),
    method("Records.collection", "The collection with this name, created when first written.", [param("name", NAME)], ref("Collection"),
           ("InvalidName", "Unavailable"), result_name="collection"),
    method("Records.exportAll", "Every collection as ndjson: one line per index, then one per document, collections in name order; dates as {\"$date\": ISO text}. "
           "Each line follows the records line schema (records-line.schema.json). The order of a collection's indexes and documents, and of "
           "the fields an update added, is not fixed: compare two exports document by document, by collection and _id.",
           [], TEXT, ("Unavailable",), result_name="ndjson"),
    method("Records.importAll", "Adds the lines of an export. Every line is checked before any is written; a document whose _id or unique key "
           "is already present refuses the whole import.",
           [param("ndjson", TEXT)], ref("ImportResult"), ("DuplicateKey", "InvalidDocument", "Unavailable")),
    method("Records.close", "Releases the store; later calls on this handle fail with unavailable.", [], {"type": "null"}),
    method("Collection.insertOne", "Stores a copy of the document; a missing _id is generated. The argument is not changed.",
           [param("doc", {"type": "object"})], {"type": "object", "properties": {"insertedId": ID}, "required": ["insertedId"]},
           ("DuplicateKey", "InvalidDocument")),
    method("Collection.findOne", "The first matching document in sort order after skip, or null; without a sort, which matching document is not fixed.",
           [FILTER, param("options", ref("FindOptions"), required=False)], {"oneOf": [ref("Doc"), {"type": "null"}]}, ("InvalidFilter",), result_name="doc"),
    method("Collection.find", "The matching documents in sort order. Without a sort their order is not fixed (MongoDB gives the order of an index it "
           "uses), so sort whenever the order matters.", [FILTER, param("options", ref("FindOptions"), required=False)],
           {"type": "array", "items": ref("Doc")}, ("InvalidFilter",), result_name="docs"),
    method("Collection.countDocuments", "How many documents match.", [FILTER], INTEGER, ("InvalidFilter",), result_name="count"),
    method("Collection.updateOne", "Changes one matching document (which one is not fixed when several match). With upsert and no match, inserts the "
           "filter's equality fields with the update applied: field values, $eq and a $in of one value, also inside $and and a one-clause $or; "
           "a field given twice is refused. The new document's _id is the one the filter or $set gives, else a generated one.",
           [param("filter", ref("Filter")), param("update", ref("Update")), param("options", ref("UpdateOptions"), required=False)], ref("UpdateResult"),
           ("InvalidFilter", "InvalidUpdate", "DuplicateKey", "InvalidDocument")),
    method("Collection.updateMany", "Changes every matching document.", [param("filter", ref("Filter")), param("update", ref("Update"))],
           {"type": "object", "properties": {"matchedCount": INTEGER, "modifiedCount": INTEGER}, "required": ["matchedCount", "modifiedCount"]},
           ("InvalidFilter", "InvalidUpdate", "DuplicateKey", "InvalidDocument")),
    method("Collection.findOneAndUpdate", "Changes the first matching document in sort order (without a sort, which one is not fixed) in one step and returns "
           "it as it was (returnDocument before, the default) or as it became; of two callers racing for one document only one matches. With upsert "
           "and no match it inserts as updateOne does and gives null for returnDocument before.",
           [param("filter", ref("Filter")), param("update", ref("Update")), param("options", ref("FindOneAndUpdateOptions"), required=False)],
           {"oneOf": [ref("Doc"), {"type": "null"}]}, ("InvalidFilter", "InvalidUpdate", "DuplicateKey", "InvalidDocument"), result_name="doc"),
    method("Collection.deleteOne", "Removes one matching document (which one is not fixed when several match).", [param("filter", ref("Filter"))],
           {"type": "object", "properties": {"deletedCount": INTEGER}, "required": ["deletedCount"]}, ("InvalidFilter",)),
    method("Collection.deleteMany", "Removes every matching document.", [param("filter", ref("Filter"))],
           {"type": "object", "properties": {"deletedCount": INTEGER}, "required": ["deletedCount"]}, ("InvalidFilter",)),
    method("Collection.createIndexes", "Adds the indexes; one with the key of an index already there and other options replaces it. A unique index the "
           "documents break is refused, and the index it would replace stays.",
           [param("indexes", {"type": "array", "items": ref("IndexSpec")})], {"type": "null"}, ("InvalidFilter", "DuplicateKey")),
    method("Collection.listIndexes", "The indexes created on the collection, without the built-in _id index, in no fixed order.", [],
           {"type": "array", "items": ref("IndexSpec")}, result_name="indexes"),
    method("isDuplicateKey", "Whether an error is a records duplicate-key error.", [param("error", ANY)], BOOLEAN),
    method("newId", "A new document id: the creation second as 8 hexadecimal characters, then 8 random bytes.",
           [param("now", {"description": "A function returning the current Date."}, required=False)], ID, result_name="id"),
    method("validName", "Whether a collection name is allowed.", [param("name", ANY)], BOOLEAN),
    method("RecordsError", "The error every store operation throws, with one of the RecordsErrorCode codes.",
           [param("code", ref("RecordsErrorCode")), param("message", TEXT)], {"type": "object"}, result_name="error"),
]

doc = document("com.clodhub/records", "Collections of documents with the part of the MongoDB query language the web shop uses, so stores can be swapped: "
               "memory-records keeps them in the process and a file, mongodb-records in a MongoDB database. Operations are asynchronous and "
               "copy documents in and out. A store's export can be imported by any other.",
               {"server": "server/index.ts"}, methods, schemas, errors)
write(doc, CLASS / "records.json")

line = {
    "$schema": "https://json-schema.org/draft/2020-12/schema", "title": "com.clodhub/records-line", "x-version": "1.0.0",
    "description": "One line of a records export: an index or a document of a collection. Dates are {\"$date\": ISO 8601 text}.",
    "type": "object",
    "properties": {
        "collection": NAME,
        "index": {"type": "object", "properties": {"key": {"type": "object", "additionalProperties": {"enum": [1, -1]}, "minProperties": 1},
                                                  "unique": BOOLEAN, "sparse": BOOLEAN,
                                                  "expireAfterSeconds": {"type": "integer", "minimum": 0, "maximum": 2147483647}},
                  "required": ["key"], "additionalProperties": False},
        "document": {"type": "object", "properties": {"_id": {"type": "string", "minLength": 1}}, "required": ["_id"]},
    },
    "required": ["collection"],
    "oneOf": [{"properties": {"index": True}, "required": ["index"]}, {"properties": {"document": True}, "required": ["document"]}],
    "additionalProperties": False,
    "x-clodhub-modules": {},
}
(CLASS / "records-line.schema.json").write_text(json.dumps(line, indent=2) + "\n", encoding="utf-8")
print("wrote", CLASS / "records.json", CLASS / "records-line.schema.json")
