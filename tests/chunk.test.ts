import { describe, expect, it } from "vitest";
import { isSafeKhmerCut, splitIntoSections, splitKhmerSentences, splitSentences } from "@/lib/chunk";

describe("splitSentences", () => {
  it("does not split abbreviations, titles, decimals, initials or URLs", () => {
    const s = splitSentences(
      "Dr. Smith met Mr. J. K. Rowling at 8:30 a.m. near the U.S. embassy. The price rose 3.5% to $25.99! Visit www.example.com today? Yes.",
    );
    expect(s).toEqual([
      "Dr. Smith met Mr. J. K. Rowling at 8:30 a.m. near the U.S. embassy.",
      "The price rose 3.5% to $25.99!",
      "Visit www.example.com today?",
      "Yes.",
    ]);
  });

  it("keeps closing quotes with their sentence and splits dialogue lines", () => {
    expect(splitSentences('She asked, "Are you ready?" He said yes.\nQ: Why?\nA: Because.')).toEqual([
      'She asked, "Are you ready?"',
      "He said yes.",
      "Q: Why?",
      "A: Because.",
    ]);
  });
});

describe("splitIntoSections", () => {
  it("returns one section for short text", () => {
    expect(splitIntoSections("Hello there. How are you?", 1500)).toEqual([{ text: "Hello there. How are you?", boundaryAfter: "end" }]);
  });

  it("returns nothing for blank text", () => {
    expect(splitIntoSections("  \n\n ", 1500)).toEqual([]);
  });

  it("packs paragraphs and splits at paragraph boundaries, preserving order and all text", () => {
    const paras = Array.from({ length: 12 }, (_, i) => `Paragraph ${i + 1}. ` + "This is a sentence about learning English. ".repeat(6).trim());
    const text = paras.join("\n\n");
    const sections = splitIntoSections(text, 800);
    expect(sections.length).toBeGreaterThan(1);
    for (const s of sections) expect(s.text.length).toBeLessThanOrEqual(800);
    expect(sections.slice(0, -1).every((s) => s.boundaryAfter === "paragraph")).toBe(true);
    expect(sections.at(-1)!.boundaryAfter).toBe("end");
    const norm = (t: string) => t.replace(/\s+/g, " ").trim();
    expect(norm(sections.map((s) => s.text).join(" "))).toBe(norm(text));
  });

  it("splits a long paragraph at sentence endings without breaking words", () => {
    const text = Array.from({ length: 60 }, (_, i) => `Sentence number ${i + 1} costs $25 and ends here.`).join(" ");
    const sections = splitIntoSections(text, 500);
    for (const s of sections) {
      expect(s.text.length).toBeLessThanOrEqual(500);
      expect(s.text).toMatch(/\.$/);
      expect(s.text).toMatch(/^Sentence number \d+/);
    }
    expect(sections.map((s) => s.text).join(" ")).toBe(text);
  });

  it("splits an over-long sentence at commas, never between a number and its unit or inside a name", () => {
    const sentence =
      "We travelled from Siem Reap to New York, " +
      Array.from({ length: 40 }, (_, i) => `carrying ${i + 5} kilograms of books`).join(", ") +
      " and then we rested.";
    const sections = splitIntoSections(sentence, 300);
    expect(sections.length).toBeGreaterThan(1);
    for (const s of sections) {
      expect(s.text.length).toBeLessThanOrEqual(300);
      expect(s.text).not.toMatch(/\d$/);
      expect(s.text).not.toMatch(/^kilograms/);
    }
    expect(sections[0].text).toContain("Siem Reap");
    expect(sections.map((s) => s.text).join(" ")).toBe(sentence);
  });

  it("falls back to safe word breaks when there is no punctuation", () => {
    const text = Array.from({ length: 200 }, (_, i) => (i % 10 === 0 ? `Dr. Lee ${i} km` : "word")).join(" ");
    const sections = splitIntoSections(text, 250);
    for (const s of sections) {
      expect(s.text.length).toBeLessThanOrEqual(250);
      expect(s.text).not.toMatch(/(\d|Dr\.)$/);
    }
    expect(sections.map((s) => s.text).join(" ")).toBe(text);
  });
});

describe("splitKhmerSentences", () => {
  const split = (t: string) => {
    const pieces = splitKhmerSentences(t);
    expect(pieces.join("")).toBe(t);
    return pieces.map((p) => p.trim());
  };

  it("splits at ។ and ៕ with or without a space after them", () => {
    expect(split("ខ្ញុំទៅផ្សារ។អ្នកទៅណា? គាត់នៅផ្ទះ។ ចប់៕")).toEqual(["ខ្ញុំទៅផ្សារ។", "អ្នកទៅណា?", "គាត់នៅផ្ទះ។", "ចប់៕"]);
  });

  it("keeps ។ល។ (etc.), closing quotes, abbreviations, decimals and URLs whole", () => {
    expect(split("មានផ្លែស្វាយ ចេក ។ល។ គាត់និយាយថា «មកនេះ!» ហើយដើរ។")).toEqual(["មានផ្លែស្វាយ ចេក ។ល។", "គាត់និយាយថា «មកនេះ!»", "ហើយដើរ។"]);
    expect(split("ក្នុងឆ្នាំ ព.ស. ២៥៦៨ តម្លៃ ៣.៥ ដុល្លារ នៅ www.example.com?a=1 ជាមួយ Dr. Sok។")).toHaveLength(1);
  });
});

describe("splitIntoSections in Khmer", () => {
  const phrase = "ខ្ញុំស្រឡាញ់ភាសាខ្មែរនិងស្ត្រីកម្ពុជាដែលធ្វើការក្នុងក្រុមហ៊ុន";
  /** Checks limits, lost text and every cut point; returns the section texts. */
  const check = (text: string, max: number) => {
    const texts = splitIntoSections(text, max, "km").map((s) => s.text);
    let at = 0;
    for (const t of texts) {
      expect(t.length).toBeLessThanOrEqual(max);
      const found = text.indexOf(t, at);
      expect(text.slice(at, found).trim()).toBe("");
      if (found > 0) expect(isSafeKhmerCut(text, found)).toBe(true);
      at = found + t.length;
    }
    expect(text.slice(at).trim()).toBe("");
    return texts;
  };

  it("splits long text at sentence marks without adding spaces", () => {
    const text = `${phrase}។`.repeat(40);
    const texts = check(text, 500);
    expect(texts.length).toBeGreaterThan(1);
    for (const t of texts) expect(t).toMatch(/។$/);
    expect(texts.join("")).toBe(text);
  });

  it("splits a sentence with no spaces between words, never inside a cluster", () => {
    for (let max = 20; max < 90; max++) check(phrase.repeat(12), max);
  });

  it("stays safe when the browser has no word segmenter", () => {
    const Segmenter = Intl.Segmenter;
    try {
      Object.assign(Intl, { Segmenter: undefined });
      for (let max = 10; max < 60; max++) check(phrase.repeat(5), max);
    } finally {
      Object.assign(Intl, { Segmenter });
    }
  });

  it("prefers spaces and zero-width spaces, and keeps numbers with their units", () => {
    for (const t of check(`${phrase} `.repeat(20).trim(), 200)) expect(t.endsWith("ក្រុមហ៊ុន")).toBe(true);
    for (const t of check(Array(80).fill("ស្រឡាញ់").join("\u200B"), 100)) expect(t.replace(/\u200B$/, "")).toMatch(/ស្រឡាញ់$/);
    for (const t of check("ទម្ងន់ ២៥ គីឡូក្រាម ".repeat(40).trim(), 150)) expect(t).not.toMatch(/[០-៩]$/);
  });

  it("knows unsafe cut points", () => {
    const word = "ស្ត្រី"; // one cluster: ស + subscript ត + subscript រ + vowel
    for (let i = 1; i < word.length; i++) expect(isSafeKhmerCut(word, i)).toBe(false);
    expect(isSafeKhmerCut("កខ", 1)).toBe(true);
    expect(isSafeKhmerCut("ផ្សេងៗ", 5)).toBe(false);
  });
});
