import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AuthForm } from "@/components/auth/AuthForm";
const mockOAuth = jest.fn();
const mockSignIn = jest.fn();
let mockLocale = "ja";
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ loading: false, signIn: mockSignIn, signUp: jest.fn() }),
}));
jest.mock("next-intl", () => ({
  useLocale: () => mockLocale,
  useTranslations: () => (key: string) => key,
}));
jest.mock("@/lib/supabase", () => ({
  supabase: {
    auth: { signInWithOAuth: (...args: unknown[]) => mockOAuth(...args) },
  },
}));
beforeEach(() => {
  jest.clearAllMocks();
  mockLocale = "ja";
  mockOAuth.mockResolvedValue({ error: null });
  mockSignIn.mockResolvedValue({ error: null });
});
it.each(["ja", "en"])(
  "preserves the operator destination through Google login in %s",
  async (locale) => {
    mockLocale = locale;
    render(<AuthForm mode="signin" returnTo="/support/admin" />);
    fireEvent.click(screen.getByRole("button", { name: "continueWithGoogle" }));
    await waitFor(() => expect(mockOAuth).toHaveBeenCalled());
    const url = new URL(mockOAuth.mock.calls[0][0].options.redirectTo);
    expect(url.origin).toBe(window.location.origin);
    expect(url.pathname).toBe(`${locale === "en" ? "/en" : ""}/auth/callback`);
    expect(url.searchParams.get("next")).toBe("/support/admin");
  },
);
it("keeps the existing Google login destination when no return path is given", async () => {
  render(<AuthForm mode="signin" />);
  fireEvent.click(screen.getByRole("button", { name: "continueWithGoogle" }));
  await waitFor(() => expect(mockOAuth).toHaveBeenCalled());
  expect(mockOAuth.mock.calls[0][0].options.redirectTo).toBe(
    `${window.location.origin}/auth/callback`,
  );
});
it("signs in with a password through the existing auth provider", async () => {
  const done = jest.fn();
  render(<AuthForm mode="signin" returnTo="/support/admin" onSuccess={done} />);
  fireEvent.change(screen.getByLabelText("email"), {
    target: { value: "operator@example.com" },
  });
  fireEvent.change(screen.getByLabelText("password"), {
    target: { value: "example-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "login" }));
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
  expect(mockSignIn).toHaveBeenCalledWith({
    email: "operator@example.com",
    password: "example-password",
  });
  expect(screen.queryByText("noAccount")).not.toBeInTheDocument();
});
it("asks for 8 characters only when a new password is being chosen", () => {
  const { rerender } = render(<AuthForm mode="signup" />);
  expect(screen.getByLabelText("password")).toHaveAttribute("minlength", "8");
  expect(screen.getByPlaceholderText("upgrade.passwordHint")).toBeVisible();

  rerender(<AuthForm mode="signin" />);
  expect(screen.getByLabelText("password")).not.toHaveAttribute("minlength");
  expect(screen.queryByPlaceholderText("upgrade.passwordHint")).toBeNull();
});
