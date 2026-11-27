// Decodes every shop API fixture's request body and answer with the generated Swift types of its document, encodes them
// again, and compares the JSON. Run from recipes/webshop:
//   authoring/api-checks/swift/check.sh
import Foundation

typealias OperationTypes = (String) -> (body: (any Codable.Type)?, answer: (Int) -> (any Codable.Type)?)?

// The generated types of each document, by the fixture folder's name.
let documents: [String: OperationTypes] = [
    "email-verification": { id in EmailVerificationHTTP.Operation(rawValue: id).map { op in (op.bodyType, op.answerType) } },
    "gift-cards": { id in GiftCardsHTTP.Operation(rawValue: id).map { op in (op.bodyType, op.answerType) } },
    "member-pricing": { id in MemberPricingHTTP.Operation(rawValue: id).map { op in (op.bodyType, op.answerType) } },
    "opening-hours": { id in OpeningHoursHTTP.Operation(rawValue: id).map { op in (op.bodyType, op.answerType) } },
    "payments": { id in PaymentsHTTP.Operation(rawValue: id).map { op in (op.bodyType, op.answerType) } },
    "promotions": { id in PromotionsHTTP.Operation(rawValue: id).map { op in (op.bodyType, op.answerType) } },
    "reservations": { id in ReservationsHTTP.Operation(rawValue: id).map { op in (op.bodyType, op.answerType) } },
    "shop": { id in ShopHTTP.Operation(rawValue: id).map { op in (op.bodyType, op.answerType) } },
    "shop-catalogue": { id in ShopCatalogueHTTP.Operation(rawValue: id).map { op in (op.bodyType, op.answerType) } },
    "staff-access": { id in StaffAccessHTTP.Operation(rawValue: id).map { op in (op.bodyType, op.answerType) } },
]

func roundTrip<T: Codable>(_ type: T.Type, _ data: Data) throws -> Data {
    try JSONEncoder().encode(try JSONDecoder().decode(type, from: data))
}

func roundTrip(of type: any Codable.Type, _ data: Data) throws -> Data {
    try roundTrip(type, data)
}

// The same JSON: equal objects, arrays and text, equal numbers, and booleans only equal to booleans.
func same(_ a: Any, _ b: Any) -> Bool {
    switch (a, b) {
    case let (x as [String: Any], y as [String: Any]):
        return x.count == y.count && x.allSatisfy { key, value in y[key].map { same(value, $0) } ?? false }
    case let (x as [Any], y as [Any]):
        return x.count == y.count && zip(x, y).allSatisfy { same($0, $1) }
    case let (x as NSNumber, y as NSNumber):
        let xBoolean = CFGetTypeID(x) == CFBooleanGetTypeID()
        let yBoolean = CFGetTypeID(y) == CFBooleanGetTypeID()
        return xBoolean == yBoolean && (xBoolean ? x.boolValue == y.boolValue : x.compare(y) == .orderedSame)
    case let (x as String, y as String):
        return x == y
    case (is NSNull, is NSNull):
        return true
    default:
        return false
    }
}

func check(_ type: any Codable.Type, _ value: Any, _ label: String) -> String? {
    do {
        let data = try JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed])
        let back = try JSONSerialization.jsonObject(with: try roundTrip(of: type, data), options: [.fragmentsAllowed])
        return same(value, back) ? nil : "\(label): \(type) writes back different JSON"
    } catch {
        return "\(label): \(type): \(error)"
    }
}

let root = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "implementation/tests/fixtures/api/v1")
let manager = FileManager.default
var problems: [String] = []
var checked = 0
let owners = try manager.contentsOfDirectory(atPath: root.path).filter { !$0.hasPrefix(".") }.sorted()
for owner in owners {
    guard let types = documents[owner] else {
        problems.append("\(owner): no generated Swift types for this folder")
        continue
    }
    let folder = root.appendingPathComponent(owner)
    for name in try manager.contentsOfDirectory(atPath: folder.path).filter({ $0.hasSuffix(".json") }).sorted() {
        let label = "\(owner)/\(name)"
        let operationId = String(name.split(separator: ".")[0])
        guard let operation = types(operationId) else {
            problems.append("\(label): no operation \(operationId)")
            continue
        }
        let fixture = try JSONSerialization.jsonObject(with: try Data(contentsOf: folder.appendingPathComponent(name))) as! [String: Any]
        let request = fixture["request"] as! [String: Any]
        let status = (fixture["status"] as! NSNumber).intValue
        if let body = request["body"] {
            if let type = operation.body {
                if let problem = check(type, body, "\(label) body") { problems.append(problem) } else { checked += 1 }
            } else {
                problems.append("\(label): a body for an operation that takes none")
            }
        }
        let answer = fixture["answer"] ?? NSNull()
        if let type = operation.answer(status) {
            if let problem = check(type, answer, "\(label) answer") { problems.append(problem) } else { checked += 1 }
        } else if !(answer is NSNull) && !(answer is String) {
            problems.append("\(label): a JSON answer for status \(status), which has no type")
        }
    }
}

// Values a later version adds are kept: an unknown status and an unknown kind are read and written back unchanged.
let later = #"{"id":"b1","token":"t1","status":"archived","payment":{"kind":"voucher"}}"#
if let back = try? JSONSerialization.jsonObject(with: roundTrip(ReservationsHTTP.BookingCreated.self, Data(later.utf8))) as? [String: Any] {
    if back["status"] as? String != "archived" || (back["payment"] as? [String: Any])?["kind"] as? String != "voucher" {
        problems.append("unknown values: not kept")
    }
} else {
    problems.append("unknown values: not read")
}

for problem in problems { print("FAIL \(problem)") }
print("Swift: \(checked) bodies and answers decoded and written back, \(problems.count) problems")
exit(problems.isEmpty ? 0 : 1)
