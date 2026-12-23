// Paste your Supabase project's values here (Supabase dashboard → Project Settings → API).
// The "anon public" key is meant to be public: your data is protected by the
// row-level security rules in supabase.sql, not by hiding this key.
window.PUNCHCARD_CONFIG = {
  supabaseUrl: "https://xhzirajhrmmambdspqvp.supabase.co",
  supabaseAnonKey: "sb_publishable_nrbS3FLwcPFFYaH3-bZUQQ_vJjAFTvO",
  // The website's address. The phone apps use it for the links in emails.
  siteUrl: "https://uttam-muthukrishnan.github.io/paydial/",
  // The AI part of the assistant. Empty = only the checked answers. Fill in after docs/ASSISTANT.md:
  // "https://xhzirajhrmmambdspqvp.supabase.co/functions/v1/ask"
  assistantUrl: "",
  // Sending invoices through Mollie. Empty = invoices can be printed or saved as a PDF. Fill in after docs/INVOICES.md:
  // "https://xhzirajhrmmambdspqvp.supabase.co/functions/v1/mollie"
  invoiceUrl: "",
};
