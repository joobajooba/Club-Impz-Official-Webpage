import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from './supabase.js';

const AuthContext = createContext(null);

// Knows who is signed in and loads their own profile row (Row Level Security allows only theirs).
export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined); // undefined = still checking
  const [profile, setProfile] = useState(null);
  const userId = session?.user?.id;

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const loadProfile = useCallback(async () => {
    if (!userId) return setProfile(null);
    const { data } = await supabase
      .from('profiles')
      .select('username, age_group, country, news_opt_in, terms_version, terms_accepted_at, wallet_address, wallet_verified_at, avatar_imp')
      .eq('id', userId)
      .maybeSingle();
    setProfile(data);
  }, [userId]);

  // Kept out of onAuthStateChange: Supabase advises against awaiting its calls inside that callback.
  useEffect(() => { loadProfile(); }, [loadProfile]);

  return (
    <AuthContext.Provider value={{ session, profile, loading: session === undefined, reloadProfile: loadProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
