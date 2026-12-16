import { assert, load } from "./runtime.mjs";

for (const entry of ["web/index.ts", "server/index.ts"]) {
  const money = await load(entry);
  const value = money.moneyValue(1005, "EUR");
  assert.deepEqual(money.scaleMoney(value, 1, 2), { amountMinor: 503, currency: "EUR" });
  assert.deepEqual(money.scaleMoney(money.moneyValue(-1005, "EUR"), 1, 2), { amountMinor: -503, currency: "EUR" });
  assert.deepEqual(money.addMoney(value, money.moneyValue(-5, "EUR")), { amountMinor: 1000, currency: "EUR" });
  assert.throws(() => money.addMoney(value, money.moneyValue(1, "USD")), RangeError);
  assert.throws(() => money.moneyValue(1.5, "EUR"), RangeError);
  assert.throws(() => money.moneyValue(1, "ZZZ"), RangeError);
  assert.throws(() => money.validateMoney({ ...value, extra: true }), TypeError);
  for (const currency of ["JPY", "EUR", "KWD", "CLF"]) {
    for (const amount of [0, -1, 1, Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER]) {
      const original = money.moneyValue(amount, currency);
      assert.deepEqual(money.moneyFromDecimal(money.moneyToDecimal(original), currency), original);
    }
  }
  assert.deepEqual(money.moneyFromDecimal("-1.005", "EUR"), { amountMinor: -101, currency: "EUR" });
  assert.throws(() => money.moneyFromDecimal("1,000", "EUR"), TypeError);
  assert.throws(() => money.moneyFromDecimal(1.005, "EUR"), TypeError);
  assert.throws(() => money.scaleMoney(money.moneyValue(Number.MAX_SAFE_INTEGER, "EUR"), 2), RangeError);
  assert.throws(() => money.scaleMoney(value, 1, 0), RangeError);
  assert.deepEqual(money.allocateMoney(money.moneyValue(5, "EUR"), [1, 1, 1]).map(part => part.amountMinor), [2, 2, 1]);
  assert.deepEqual(money.allocateMoney(money.moneyValue(-5, "EUR"), [1, 1, 1]).map(part => part.amountMinor), [-2, -2, -1]);
  for (let amount = -31; amount <= 31; amount++) {
    const parts = money.allocateMoney(money.moneyValue(amount, "KWD"), [0, 7, 3]);
    assert.equal(parts[0].amountMinor, 0);
    assert.equal(parts.reduce((sum, part) => sum + part.amountMinor, 0), amount);
  }
  assert.deepEqual(value, { amountMinor: 1005, currency: "EUR" });
}
console.log("Exact money values, rounding, overflow and remainder allocation passed");
