interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_KING_CODES_GATEWAY?: string;
}
interface ImportMeta { readonly env: ImportMetaEnv; }
