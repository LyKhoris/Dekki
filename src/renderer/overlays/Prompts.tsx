export function AuthPrompt({ signIn, browseOffline }: { signIn: () => void; browseOffline: () => void }) {
  return <div className="auth-message"><p>Your Pixiv session has expired. Your Decks and cached artwork are still here.</p><div className="button-row"><button className="primary" onClick={signIn}>Sign in</button><button onClick={browseOffline}>Browse offline</button></div></div>
}

export function LoginErrorPrompt({ message, retry, close }: { message: string; retry: () => void; close: () => void }) {
  return <div className="login-error"><p>{message}</p><div className="button-row"><button className="primary" onClick={retry}>Try again</button><button onClick={close}>Close</button></div></div>
}

export function SearchSignedOut({ signIn }: { signIn: () => void }) {
  return <div className="fallback"><p>Sign in to Pixiv to search for tags.</p><button className="primary" onClick={signIn}>Sign in to Pixiv</button></div>
}
