#!/usr/bin/env python3
"""Writes classes/customer-wallet-class/customer-wallet.json and wallet-item.schema.json."""
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import BOOLEAN, DATE, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "customer-wallet-class"
ALL = ("web", "swift", "kotlin")
NATIVE = ("swift", "kotlin")
NOTHING = {"type": "null"}
KINDS = ["booking", "giftCard", "giftCardPurchase", "member"]
INSTANT_OR_NULL = {"oneOf": [DATE, {"type": "null"}]}
ITEMS = {"type": "array", "items": {"$ref": "#/components/schemas/WalletItem"}}

schemas = {
    "WalletItemKind": {"enum": KINDS, "description": "In this order. Swift WalletItemKind cases of the same names; Kotlin BOOKING, GIFT_CARD, "
                                                     "GIFT_CARD_PURCHASE, MEMBER with these codes."},
    "WalletItem": {"type": "object", "description": "One thing the customer keeps (Swift struct WalletItem, Codable; Kotlin data class WalletItem with "
                                                    "java.time.Instant). The wallet knows nothing of the server: snapshot is its last answer about the item, as JSON text.",
                   "properties": {
                       "kind": ref("WalletItemKind"), "id": {"type": "string", "minLength": 1},
                       "secret": {"type": "string", "description": "A booking's cancel token, a card's code; may be empty until known."},
                       "snapshot": {"type": ["string", "null"], "description": "JSON text; null before the first refresh."},
                       "refreshedAt": {**INSTANT_OR_NULL, "description": "When the snapshot was answered; null before the first refresh."},
                       "expiresAt": {**INSTANT_OR_NULL, "description": "When the item stops mattering (a booking's end, a card's expiry or last use); null keeps it."}},
                   "required": ["kind", "id", "secret", "snapshot", "refreshedAt", "expiresAt"], "additionalProperties": False},
    "KeyValueStorage": {"type": "object", "description": "localStorage or anything with the same three functions.", "required": ["getItem", "setItem", "removeItem"],
                        "properties": {"getItem": {"description": "Function (key) => string | null."}, "setItem": {"description": "Function (key, value) => void."},
                                       "removeItem": {"description": "Function (key) => void."}}},
    "WalletOptions": {"type": "object", "properties": {
        "key": {"type": "string", "default": "clodhub.customer-wallet", "description": "The storage key."},
        "keepDays": {"type": "integer", "minimum": 0, "maximum": 3650, "default": 30, "description": "Days an expired item stays."},
        "now": {"description": "A function giving the current Date."}}, "additionalProperties": False},
    "Wallet": {"type": "object", "description": "createWallet's object; its functions are the Wallet.* methods.",
               "required": ["items", "put", "remove", "prune", "clear", "subscribe"]},
    "ImportResult": {"type": "object", "properties": {"imported": {"type": "integer", "minimum": 0},
                                                      "rejected": {"type": "array", "items": TEXT, "description": "Lines that were not wallet-item records."}},
                     "required": ["imported", "rejected"], "additionalProperties": False},
}

errors = {
    "InvalidItem": (-32080, "RangeError (Swift: precondition failure; Kotlin: IllegalArgumentException): an unknown kind, an empty id, a value of the wrong "
                            "type or keepDays outside 0 to 3650 (programmer error)"),
    "StorageFailure": (-32081, "Swift KeychainWalletStorage.Failure with the Keychain's OSStatus; Kotlin IOException or GeneralSecurityException from the "
                               "file or the Keystore"),
}

methods = [
    method("merge", "The items of both lists, one per kind and id, in kind order (booking, giftCard, giftCardPurchase, member) then id order (UTF-16 code "
           "units). Of two items with one kind and id the later refresh wins (no refresh is the earliest; a tie goes to the one later in the lists), "
           "but a secret is never replaced by an empty one. Swift WalletItems.merge(_:_:); Kotlin merge(current, incoming).",
           [param("current", ITEMS), param("incoming", ITEMS)], ITEMS, ("InvalidItem",), tags=ALL, result_name="items"),
    method("prune", "The items to keep, in their order: those with no expiry, or that expired at most keepDays before now. Swift "
           "WalletItems.prune(_:now:keepDays:); Kotlin prune(items, now, keepDays).",
           [param("items", ITEMS), param("now", DATE), param("keepDays", {"type": "integer", "minimum": 0, "maximum": 3650})], ITEMS, ("InvalidItem",),
           tags=ALL, result_name="items"),
    method("createWallet", "Web: the wallet kept in the browser's storage under options.key as {format: 1, items} with ISO 8601 instants, "
           "unencrypted (the browser has no secret store); text that cannot be read counts as an empty wallet.",
           [param("storage", ref("KeyValueStorage")), param("options", ref("WalletOptions"), required=False)], ref("Wallet"), ("InvalidItem",),
           tags=("web",), result_name="wallet"),
    method("Wallet.items", "The items, read from the storage each time (another page may have changed them).", [], ITEMS, tags=("web",), result_name="items"),
    method("Wallet.put", "Merges the items in and keeps the result; listeners hear it when the wallet changed.", [param("items", ITEMS)], ITEMS,
           ("InvalidItem",), tags=("web",), result_name="items"),
    method("Wallet.remove", "Removes the item of that kind and id; false when there is none.", [param("kind", ref("WalletItemKind")), param("id", TEXT)],
           BOOLEAN, tags=("web",), result_name="removed"),
    method("Wallet.prune", "Removes the items that expired more than keepDays ago.", [], ITEMS, tags=("web",), result_name="items"),
    method("Wallet.clear", "Removes every item.", [], NOTHING, tags=("web",), result_name="none"),
    method("Wallet.subscribe", "Adds a listener (items) => void; returns a function () => void that removes it.",
           [param("listener", {"description": "Function (items: WalletItem[]) => void."})], {"description": "Function () => void."}, tags=("web",),
           result_name="unsubscribe"),
    method("exportAll", "Web: every item as one com.clodhub/wallet-item record per line (wallet-item.schema.json), to move a wallet to another browser.",
           [param("storage", ref("KeyValueStorage")), param("key", TEXT, required=False)], {"type": "string", "description": "ndjson"}, tags=("web",),
           result_name="ndjson"),
    method("importAll", "Web: merges the records of an export into the wallet and lists the lines that were not records.",
           [param("storage", ref("KeyValueStorage")), param("ndjson", TEXT), param("key", TEXT, required=False)], ref("ImportResult"), tags=("web",),
           result_name="result"),
    method("CustomerWallet.init", "Swift: @MainActor CustomerWallet(storage: WalletStorage = KeychainWalletStorage(), keepDays: 30, now:), an "
           "ObservableObject whose @Published items SwiftUI views observe. Kotlin: CustomerWallet(storage, keepDays = 30, now) with "
           "subscribe(listener). Bytes that cannot be read or opened count as an empty wallet; an import from the application's server brings the items back.",
           [param("storage", {"description": "WalletStorage: load, save and clear of the wallet's bytes."}),
            param("keepDays", {"type": "integer", "minimum": 0, "maximum": 3650, "default": 30}, required=False),
            param("now", {"description": "A function giving the current Date or Instant."}, required=False)],
           {"description": "CustomerWallet."}, tags=NATIVE, result_name="wallet"),
    method("CustomerWallet.items", "The items (Swift @Published, Kotlin a read-only property).", [], ITEMS, tags=NATIVE, result_name="items"),
    method("CustomerWallet.put", "Merges the items in (a purchase, a refresh, an import from a server), as merge does, and keeps the result.", [param("items", ITEMS)],
           ITEMS, ("StorageFailure",), tags=NATIVE, result_name="items"),
    method("CustomerWallet.remove", "Removes the item of that kind and id; false when there is none.",
           [param("kind", ref("WalletItemKind")), param("id", TEXT)], BOOLEAN, ("StorageFailure",), tags=NATIVE, result_name="removed"),
    method("CustomerWallet.prune", "Removes the items that expired more than keepDays ago.", [], ITEMS, ("StorageFailure",), tags=NATIVE, result_name="items"),
    method("CustomerWallet.clear", "Removes every item and the kept bytes.", [], NOTHING, ("StorageFailure",), tags=NATIVE, result_name="none"),
    method("CustomerWallet.subscribe", "Kotlin: adds a listener (List<WalletItem>) -> Unit told after every change; returns a function that removes it "
           "(wrap it in a Compose state or a StateFlow in the application).",
           [param("listener", {"description": "Function (List<WalletItem>) -> Unit."})], {"description": "Function () -> Unit."}, tags=("kotlin",),
           result_name="unsubscribe"),
    method("KeychainWalletStorage.init", "Swift: the wallet as one generic password item of the Keychain (service com.clodhub.customer-wallet, account "
           "wallet), kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly and the data protection keychain, so it never leaves the device.",
           [param("service", TEXT, required=False), param("account", TEXT, required=False)], {"description": "KeychainWalletStorage."},
           tags=("swift",), result_name="storage"),
    method("EncryptedFileWalletStorage.init", "Kotlin: the wallet in a file of the application's private folder (customer-wallet.sealed), sealed with "
           "AES-GCM under a 256-bit key the Android Keystore makes and keeps on the device (alias com.clodhub.customer-wallet); written beside the "
           "file and moved over it. EncryptedFileWalletStorage(context) or (file, keyAlias).",
           [param("context", {"description": "android.content.Context, or a java.io.File and a key alias."})], {"description": "EncryptedFileWalletStorage."},
           tags=("kotlin",), result_name="storage"),
    method("MemoryWalletStorage.init", "The wallet in memory, for previews and checks.", [], {"description": "MemoryWalletStorage."}, tags=NATIVE,
           result_name="storage"),
]

doc = document("com.clodhub/customer-wallet", "The customer's bookings (with their cancel tokens), gift cards, gift card purchases and member codes "
               "kept on their device, each with its server's last answer about it, so the component knows nothing of the server: merge and prune "
               "written the same way in TypeScript, Swift and Kotlin (checked against one set of fixtures), kept in the Keychain on Apple devices, "
               "in a file sealed with an Android Keystore key on Android, and in the browser's storage on the website. The application refreshes "
               "the items from its server, and puts in the items a server gives back (to an app installed later), each with its snapshot.",
               {"web": "web/index.ts", "apple": "apple/Sources", "android": "android/src/main/java"}, methods, schemas, errors)
write(doc, CLASS / "customer-wallet.json")

item = {
    "$schema": "https://json-schema.org/draft/2020-12/schema", "title": "com.clodhub/wallet-item", "x-version": "1.0.0",
    "description": "One item of a customer's wallet, as exportAll writes it (one per line) and the website keeps it. Instants are ISO 8601 text in UTC.",
    "type": "object",
    "properties": {
        "kind": {"enum": KINDS}, "id": {"type": "string", "minLength": 1}, "secret": {"type": "string"},
        "snapshot": {"type": ["string", "null"], "description": "The server's last answer about the item, as JSON text."},
        "refreshedAt": {"type": ["string", "null"], "format": "date-time"},
        "expiresAt": {"type": ["string", "null"], "format": "date-time"},
    },
    "required": ["kind", "id", "secret", "snapshot", "refreshedAt", "expiresAt"],
    "additionalProperties": False,
    "x-clodhub-modules": {},
}
(CLASS / "wallet-item.schema.json").write_text(json.dumps(item, indent=2) + "\n", encoding="utf-8")
print("wrote", CLASS / "customer-wallet.json", CLASS / "wallet-item.schema.json")
