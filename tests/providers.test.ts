import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/tts/route";
import { encodeWav } from "@/lib/audio";
import { getProvider, stripWavHeader } from "@/lib/server/providers";

const body = {
  text: "សួស្តី។",
  provider: "gemini",
  voiceId: "Kore",
  style: "normal",
  speed: 1,
  pitch: "normal",
  pause: "natural",
  pronunciations: [],
};
const post = (extra: Record<string, unknown>) =>
  POST(new Request("http://localhost/api/tts", { method: "POST", body: JSON.stringify({ ...body, ...extra }) }));

const wav = encodeWav(new Float32Array(2400).fill(0.25), 24000);
const fetchMock = vi.fn();
const sent = () => {
  const [url, init] = fetchMock.mock.calls[0];
  return { url: String(url), json: JSON.parse(init.body) };
};

beforeEach(() => {
  for (const name of ["TTS_PROVIDER", "GEMINI_TTS_MODEL", "GEMINI_KHMER_TTS_MODEL", "GEMINI_API_BASE_URL", "GOOGLE_API_KEY"]) vi.stubEnv(name, "");
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  fetchMock.mockReset().mockImplementation(async () =>
    Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/wav", data: Buffer.from(wav).toString("base64") } }] } }] }),
  );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Khmer requests", () => {
  it("send only the script as text, with the direction as style, and return bare PCM", async () => {
    const res = await post({ language: "km" });
    expect(res.status).toBe(200);
    const { url, json } = sent();
    expect(url).toContain("/models/gemini-3.8-flash-tts:generateContent");
    const [part] = json.contents[0].parts;
    expect(part.text).toBe("សួស្តី។");
    expect(part.speech_metadata.style).toContain("Speak Khmer");
    expect((await res.arrayBuffer()).byteLength).toBe(4800);
  });

  it("are refused for OpenAI, and default to Gemini when OpenAI is preferred", async () => {
    expect((await post({ language: "km", provider: "openai", voiceId: "marin" })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.stubEnv("TTS_PROVIDER", "openai");
    expect(getProvider(undefined, "km")?.id).toBe("gemini");
    expect(getProvider()?.id).toBe("openai");
  });
});

describe("English requests", () => {
  it("keep the same model and combined prompt, with or without a language field", async () => {
    await post({ text: "Hello.", accent: "en-US", learnerMode: "off" });
    const first = sent();
    expect(first.url).toContain("/models/gemini-2.5-flash-preview-tts:generateContent");
    expect(first.json.contents[0].parts).toEqual([{ text: expect.stringMatching(/recording an English voiceover[\s\S]*### TRANSCRIPT\nHello\.$/) }]);
    fetchMock.mockClear();
    await post({ text: "Hello.", accent: "en-US", learnerMode: "off", language: "en" });
    expect(sent()).toEqual(first);
  });
});

describe("stripWavHeader", () => {
  it("leaves bare PCM alone and reads the rate from WAV", () => {
    const pcm = new Uint8Array([1, 2, 3, 4]);
    expect(stripWavHeader(pcm)).toEqual({ pcm });
    expect(stripWavHeader(new Uint8Array(wav)).sampleRate).toBe(24000);
  });

  it("rejects WAV without readable audio", () => {
    expect(() => stripWavHeader(new Uint8Array(wav).subarray(0, 20))).toThrow("unexpected format");
  });
});
