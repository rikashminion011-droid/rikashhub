import { describe, expect, it } from "vitest";
import { cleanNoteHtml, noteText, titleFromText } from "@/features/notes/model";
import { pageDateLabel } from "@/features/diary/model";

describe("quick notes html", () => {
  it("keeps formatting and drops anything that could run", () => {
    expect(cleanNoteHtml('<p><b>Hi</b> <span style="color: rgb(220, 38, 38); position: fixed">red</span></p>')).toBe('<p><b>Hi</b> <span style="color: rgb(220, 38, 38)">red</span></p>');
    expect(cleanNoteHtml('<img src=x onerror="alert(1)"><script>alert(1)</script>ok')).toBe("alert(1)ok");
    expect(cleanNoteHtml('<p onclick="x()" style="background-image: url(javascript:alert(1))">a</p>')).toBe("<p>a</p>");
    expect(cleanNoteHtml('<a href="javascript:alert(1)">link</a>')).toBe("link");
    expect(cleanNoteHtml('<font color="#ff0000" face="Georgia">x</font>')).toBe('<span style="color: #ff0000; font-family: Georgia">x</span>');
  });

  it("keeps checklists and closes what was left open", () => {
    expect(cleanNoteHtml('<ul data-checklist="true"><li data-checked="true">Milk<li data-checked="nope">Eggs')).toBe('<ul data-checklist="true"><li data-checked="true">Milk<li>Eggs</li></li></ul>');
    expect(cleanNoteHtml("a < b > c")).toBe("a &lt; b &gt; c");
  });

  it("reads the text and makes a title from it", () => {
    const text = noteText("<h2>Shopping</h2><ul><li>Milk</li><li>Eggs&nbsp;&amp; bread</li></ul>");
    expect(text).toBe("Shopping Milk Eggs & bread");
    expect(titleFromText(text, "Note")).toBe("Shopping Milk Eggs & bread");
    expect(titleFromText("", "Note · 2026-12-14")).toBe("Note · 2026-12-14");
  });
});

describe("diary pages", () => {
  it("dates a page with the day, month and weekday", () => {
    expect(pageDateLabel("2026-12-14")).toBe("14 December 2026 · Monday");
  });
});
