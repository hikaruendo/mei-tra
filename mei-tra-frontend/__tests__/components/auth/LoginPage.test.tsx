import { render, screen, waitFor } from "@testing-library/react";
import { LoginPage } from "@/components/auth/LoginPage";
import { AuthForm } from "@/components/auth/AuthForm";
const mockReplace = jest.fn();
const mockRefresh = jest.fn();
let mockAuth: {
  loading: boolean;
  user: { id: string; isAnonymous?: boolean } | null;
};
jest.mock("@/hooks/useAuth", () => ({ useAuth: () => mockAuth }));
jest.mock("@/i18n/routing", () => ({
  useRouter: () => ({ replace: mockReplace, refresh: mockRefresh }),
}));
jest.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
jest.mock("@/components/auth/AuthForm", () => ({
  AuthForm: jest.fn(() => <div>login form</div>),
}));
beforeEach(() => {
  jest.clearAllMocks();
  mockAuth = { loading: false, user: null };
});
it("offers login in a browser with no app session", () => {
  render(<LoginPage returnTo="/support/admin" />);
  expect(screen.getByText("login form")).toBeInTheDocument();
  expect(AuthForm).toHaveBeenCalledWith(
    expect.objectContaining({ returnTo: "/support/admin", mode: "signin" }),
    undefined,
  );
  expect(mockReplace).not.toHaveBeenCalled();
});
it("continues after authentication and skips login for an existing session", async () => {
  const view = render(<LoginPage returnTo="/support/admin" />);
  mockAuth = { loading: false, user: { id: "operator" } };
  view.rerender(<LoginPage returnTo="/support/admin" />);
  await waitFor(() =>
    expect(mockReplace).toHaveBeenCalledWith("/support/admin"),
  );
  expect(mockRefresh).toHaveBeenCalled();
  expect(screen.queryByText("login form")).not.toBeInTheDocument();
});
it("allows a guest browser session to sign in with the operator account", () => {
  mockAuth.user = { id: "guest", isAnonymous: true };
  render(<LoginPage returnTo="/support/admin" />);
  expect(screen.getByText("login form")).toBeInTheDocument();
  expect(mockReplace).not.toHaveBeenCalled();
});
it("does not redirect while session restoration is pending", () => {
  mockAuth = { loading: true, user: null };
  render(<LoginPage returnTo="/support/admin" />);
  expect(screen.getByRole("status")).toBeInTheDocument();
  expect(mockReplace).not.toHaveBeenCalled();
});
