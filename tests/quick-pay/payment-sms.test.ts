import { describe, expect, it } from "vitest";
import { bankInSms, readPaymentSms } from "@/features/quick-pay/payment-sms";

const TODAY = "2026-12-30";
const read = (text: string) => readPaymentSms(text, TODAY);

describe("a bank's payment SMS", () => {
  it.each([
    ["Rs.250.00 debited from A/c XX1234 on 25-12-26; TEA SHOP credited. UPI:612110414150. Avl Bal Rs.9,000.00", 25000, "TEA SHOP", "2026-12-25"],
    ["Sent Rs.1.00\nFrom HDFC Bank A/C *1234\nTo Person A\nOn 30/12/26\nRef 612110414150\nNot You? Call 18002586161/SMS BLOCK UPI to 7308080808", 100, "Person A", "2026-12-30"],
    ["Dear UPI user A/C X1234 debited by 20.0 on date 29Dec26 trf to SHOP ONE Refno 612110414150", 2000, "SHOP ONE", "2026-12-29"],
    ["An amount of INR 1,500.50 has been DEBITED to your account XXX123 on 30/12/2026. Total Avail.bal INR 10.00", 150050, "", "2026-12-30"],
    ["You paid ₹40 to Person B", 4000, "Person B", undefined],
    ["Rs.19.99 debited. If not done by you, raise a request", 1999, "", undefined],
  ])("%s", (text, amountPaise, payee, date) => expect(read(text)).toEqual({ amountPaise, payee, date }));

  it.each(["Rs.500 credited to your A/c XX1234 by UPI", "Person A paid you ₹400", "123456 is the OTP for Rs.250 to be debited", "Payment of Rs.250 failed. Amount debited will be reversed", "Rs.99 will be debited on 31-12-26", "Lunch at 1? I paid yesterday", ""])("is not a payment: %s", (text) => expect(read(text)).toBeNull());

  it("leaves out a day that is ahead, long past or not a day", () => {
    for (const day of ["31-12-26", "01-01-26", "31-11-26", "261230"]) expect(read(`Rs.5 debited on ${day}`)?.date).toBeUndefined();
  });

  it("finds the bank only when one fits", () => {
    const bank = (id: string, mainName: string, name: string) => ({ id, mainName, name, label: `${mainName} → ${name}` });
    const banks = [bank("a", "GPay", "HDFC"), bank("b", "PhonePe", "HDFC"), bank("c", "GPay", "Canara Bank"), bank("d", "Cash", "Cash")];
    expect(bankInSms("Sent Rs.1 From HDFC Bank A/C *1234", banks)).toBe("a");
    expect(bankInSms("Rs.1 debited -Canara Bank", banks)).toBe("c");
    expect(bankInSms("Rs.1 debited", banks)).toBeNull();
    expect(bankInSms("HDFC", [bank("a", "X", "HDFC"), bank("b", "Y", "HDFC")])).toBeNull();
  });
});
