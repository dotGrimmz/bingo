import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInAnonymously, User } from 'firebase/auth';
import { auth } from '../lib/firebase';

type AuthStatus = 'loading' | 'authenticated' | 'error';

export function useAnonymousAuth() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [status, setStatus] = useState<AuthStatus>(auth.currentUser ? 'authenticated' : 'loading');
  const [error, setError] = useState<string | null>(null);
  const signingInRef = useRef(false);

  useEffect(() => {
    let isMounted = true;

    const ensureUser = async () => {
      if (auth.currentUser || signingInRef.current) {
        return;
      }

      try {
        signingInRef.current = true;
        await signInAnonymously(auth);
      } catch (err) {
        if (!isMounted) return;
        setError((err as Error).message);
        setStatus('error');
      } finally {
        signingInRef.current = false;
      }
    };

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (!isMounted) return;

      if (firebaseUser) {
        setUser(firebaseUser);
        setStatus('authenticated');
        setError(null);
        console.log('[Auth] Anonymous session active', {
          uid: firebaseUser.uid,
          createdAt: firebaseUser.metadata.creationTime
        });
      } else {
        setUser(null);
        setStatus('loading');
        ensureUser();
      }
    });

    ensureUser();

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  return { user, status, error };
}
