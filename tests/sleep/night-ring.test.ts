import { describe, expect, it } from "vitest";
import { nightRing, type AlarmRow } from "@/features/sleep/alarms";

const alarm = (id: string, data: object): AlarmRow => ({ id, parentId: null, position: 0, refId: null, createdAt: "2027-01-01T00:00:00.000Z", data: { name: "Alarm", time: "05:30", weekdays: [], date: null, sound: "sunrise", vibrate: true, on: true, ...data } }) as unknown as AlarmRow;
/** Saturday 2 January 2027, 11 at night in India. */
const night = new Date("2027-01-02T17:30:00.000Z");

describe("the alarm told when going to bed", () => {
  it("is the first one of the coming morning", () => {
    const r = nightRing([alarm("late", { time: "07:00", date: "2027-01-03" }), alarm("early", { date: "2027-01-03" })], night);
    expect(r?.at).toBe("2027-01-03T00:00:00.000Z"); // 5:30 in India
  });
  it("is nothing when alarms are off, on other days, or too far away", () => {
    expect(nightRing([], night)).toBeNull();
    expect(nightRing([alarm("off", { on: false, date: "2027-01-03" })], night)).toBeNull();
    expect(nightRing([alarm("tuesdays", { weekdays: [2] })], night)).toBeNull();
    expect(nightRing([alarm("tomorrow night", { time: "21:00", date: "2027-01-03" })], night)).toBeNull();
  });
  it("counts an alarm of that weekday", () => {
    expect(nightRing([alarm("sundays", { weekdays: [0] })], night)).not.toBeNull();
  });
});
