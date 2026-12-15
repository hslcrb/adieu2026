import {
  acceptAccountKey, accountProof, clearLocalVault, hasLocalKey, revokeLegacyShares,
} from "./vault";

export type AccountState = {
  signedIn: boolean;
  googleEnabled: boolean;
  googleLinked: boolean;
  hasLocalKey: boolean;
  needsKey: boolean;
  error?: string;
};

type Status = Pick<AccountState, "signedIn" | "googleEnabled" | "googleLinked"> & {
  pending: boolean;
  target?: string;
  vault?: string;
};
const returnKey = "adieu:google-return";

async function auth<T>(path: string, body?: object): Promise<T> {
  const response = await fetch("/api/auth/" + path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body && JSON.stringify(body),
    credentials: "same-origin", cache: "no-store", referrerPolicy: "strict-origin",
    redirect: "error", signal: AbortSignal.timeout(20000),
  });
  if (!response.headers.get("Content-Type")?.includes("application/json")) {
    throw new Error("계정 서버에 연결할 수 없어요");
  }
  const data = await response.json();
  if (response.ok) return data;
  if (response.status === 429) throw new Error("잠시 쉬었다 다시 시도해 주세요");
  if (data.error === "missing") throw new Error("복구 코드에 해당하는 계정을 찾을 수 없어요");
  if (data.error === "account" || data.error === "google") throw new Error("이 계정의 복구 코드가 맞는지 확인해 주세요");
  if (data.error === "unavailable") throw new Error("아직 Google 로그인을 사용할 수 없어요");
  if (response.status === 401) throw new Error("다시 로그인해 주세요");
  throw new Error("요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요");
}

function consentRequired(consent: boolean) {
  if (consent !== true) throw new Error("기록 보관과 개인정보 처리 안내를 확인해 주세요");
}

async function connect(status: Status, code?: string): Promise<AccountState> {
  const { id, ...tokens } = await accountProof(code);
  if (status.pending && status.target && id !== status.target) {
    throw new Error("Google 계정에 연결된 복구 코드를 입력해 주세요");
  }
  const details = await auth<{ googleLinked: boolean }>("session", {
    ...tokens, consent: true, create: code === undefined, google: status.pending,
  });
  if (code !== undefined) await acceptAccountKey(code);
  return {
    signedIn: true, hasLocalKey: true, needsKey: false, googleEnabled: status.googleEnabled,
    googleLinked: details.googleLinked,
  };
}

async function inspectAccount(): Promise<AccountState> {
  const status = await auth<Status>("status");
  const local = hasLocalKey();
  const current = local ? await accountProof().catch(() => null) : null;
  let googleResult: string | null = null;
  if (typeof window !== "undefined") {
    const query = new URLSearchParams(location.search);
    googleResult = query.get("adieu_google");
    if (googleResult) {
      const destination = sessionStorage.getItem(returnKey) ?? "/";
      sessionStorage.removeItem(returnKey);
      if (/^\/(home|result)\/[\w-]{43}\/?#[\w-]{43}$/.test(destination)) {
        history.replaceState(null, "", destination);
      } else {
        history.replaceState(null, "", "/");
      }
    }
  }
  const state = {
    signedIn: !!current && status.signedIn && current.id === status.vault,
    googleLinked: status.googleLinked, googleEnabled: status.googleEnabled, hasLocalKey: local,
    needsKey: (status.signedIn && current?.id !== status.vault) || (local && !current),
  };
  if (googleResult === "invalid" || (googleResult === "ready" && !status.pending)) {
    return { ...state, error: "Google 로그인을 마치지 못했어요. 다시 시도해 주세요" };
  }
  if (status.pending) {
    if ((status.target && current?.id !== status.target) || (local && !current)) {
      return { ...state, signedIn: false, needsKey: true };
    }
    return connect(status);
  }
  return state;
}

// React Strict Mode may mount the account gate twice during a Google redirect.
let inspecting: Promise<AccountState> | undefined;
export function getAccount() {
  return inspecting ??= inspectAccount().finally(() => { inspecting = undefined; });
}

export async function signUp(consent: boolean) {
  consentRequired(consent);
  return connect(await auth<Status>("status"));
}

export async function signIn(code: string, consent: boolean) {
  consentRequired(consent);
  if (!/^(AD26-)?[\w-]{43}$/.test(code.trim())) throw new Error("복구 코드를 다시 확인해 주세요");
  return connect(await auth<Status>("status"), code);
}

export async function startGoogle(consent: boolean): Promise<void> {
  consentRequired(consent);
  const { url } = await auth<{ url: string }>("google/start", { consent: true });
  if (new URL(url).origin !== "https://accounts.google.com") throw new Error("Google 주소를 확인하지 못했어요");
  sessionStorage.setItem(returnKey, location.pathname + location.hash);
  location.assign(url);
}

export async function signOut(): Promise<void> {
  await clearLocalVault();
  await auth("logout", {});
}

export async function deleteAccount(): Promise<void> {
  if (!hasLocalKey()) throw new Error("복구 코드로 보관함을 열어 주세요");
  const { proof } = await accountProof();
  await revokeLegacyShares();
  await auth("delete", { proof, confirm: true });
  await clearLocalVault(true);
}
