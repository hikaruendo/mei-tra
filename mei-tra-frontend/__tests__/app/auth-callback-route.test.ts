/** @jest-environment node */

import { NextRequest } from "next/server";
import { GET } from "@/app/[locale]/auth/callback/route";

const mockExchangeCodeForSession = jest.fn();

jest.mock("@/lib/supabase-server", () => ({
  createClient: jest.fn(async () => ({
    auth: {
      exchangeCodeForSession: mockExchangeCodeForSession,
    },
  })),
}));

describe("app/[locale]/auth/callback/route", () => {
  beforeEach(() => {
    mockExchangeCodeForSession.mockReset();
  });

  it("redirects to the locale-aware next path after a successful code exchange", async () => {
    mockExchangeCodeForSession.mockResolvedValue({ error: null });

    const response = await GET(
      new NextRequest(
        "http://localhost/en/auth/callback?code=abc&next=/profile",
      ),
      { params: Promise.resolve({ locale: "en" }) },
    );

    expect(mockExchangeCodeForSession).toHaveBeenCalledWith("abc");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost/en/profile",
    );
    expect(response.cookies.get("meitra_oauth_login")?.value).toBe("google");
  });

  it("redirects to the locale-aware login page when the code exchange fails", async () => {
    mockExchangeCodeForSession.mockResolvedValue({
      error: new Error("callback failed"),
    });

    const response = await GET(
      new NextRequest("http://localhost/en/auth/callback?code=abc"),
      { params: Promise.resolve({ locale: "en" }) },
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost/en/auth/login?error=auth_callback_failed",
    );
    expect(response.cookies.get("meitra_oauth_login")).toBeUndefined();
  });

  it("keeps the default locale callback path unprefixed", async () => {
    mockExchangeCodeForSession.mockResolvedValue({ error: null });

    const response = await GET(
      new NextRequest("http://localhost/auth/callback?code=abc&next=/rooms"),
      { params: Promise.resolve({ locale: "ja" }) },
    );

    expect(response.headers.get("location")).toBe("http://localhost/rooms");
  });
});

it.each(["ja", "en"])(
  "returns to the operator page after browser login (%s)",
  async (locale) => {
    mockExchangeCodeForSession.mockResolvedValue({ error: null });
    const response = await GET(
      new NextRequest(
        `http://localhost/${locale}/auth/callback?code=abc&next=%2Fsupport%2Fadmin`,
      ),
      { params: Promise.resolve({ locale }) },
    );
    expect(response.headers.get("location")).toBe(
      `http://localhost${locale === "ja" ? "" : "/en"}/support/admin`,
    );
  },
);

it.each(["//evil.example", "/\\evil.example", "/\tevil.example"])(
  "rejects external return destinations: %s",
  async (next) => {
    mockExchangeCodeForSession.mockResolvedValue({ error: null });
    const url = new URL("http://localhost/auth/callback?code=abc");
    url.searchParams.set("next", next);
    const response = await GET(new NextRequest(url), {
      params: Promise.resolve({ locale: "ja" }),
    });
    expect(response.headers.get("location")).toBe("http://localhost/");
  },
);

it("keeps the return destination after an unsuccessful OAuth attempt", async () => {
  mockExchangeCodeForSession.mockResolvedValue({ error: new Error("denied") });
  const response = await GET(
    new NextRequest(
      "http://localhost/en/auth/callback?code=abc&next=%2Fsupport%2Fadmin",
    ),
    {
      params: Promise.resolve({ locale: "en" }),
    },
  );
  const location = new URL(response.headers.get("location")!);
  expect(location.pathname).toBe("/en/auth/login");
  expect(location.searchParams.get("next")).toBe("/support/admin");
});
