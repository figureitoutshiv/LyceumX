// Step 5 can implement this contract using an authenticated Supabase client.
export interface SupabaseConfiguration {
  url: string;
  anonymousKey: string;
}
export interface BackendAdapter {
  readonly provider: "supabase";
  readonly configuration: SupabaseConfiguration;
}
