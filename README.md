# Our Virtual Christmas Tree

A static HTML/CSS/JavaScript website for GitHub Pages, connected to your existing Supabase table.

## Files

- `index.html` — page structure
- `style.css` — winter theme, responsive layout, tree and animations
- `script.js` — form, ornaments, wish display and Supabase queries
- `config.js` — the two public Supabase connection values

## 1. Add your Supabase connection

1. Open your Supabase project.
2. Open **Project Settings → API** (in some dashboard versions this is under **API Keys**).
3. Copy the **Project URL**.
4. Copy the **publishable key**. If your project shows the older `anon` / `public` key instead, that public key can also be used.
5. Open `config.js` in a plain text editor.
6. Replace only the two values:

```js
window.SUPABASE_CONFIG = {
  url: "https://YOUR-PROJECT-REF.supabase.co",
  publishableKey: "YOUR-PUBLISHABLE-OR-ANON-PUBLIC-KEY"
};
```

Do not add quotation marks inside the values. Keep the surrounding quotation marks and commas.

**Security:** This is a public website. Only use the publishable key (or legacy anon public key). Never use a `secret` key or `service_role` key. The database's Row Level Security policies are what limit public visitors to the allowed operations.

## 2. Check the Supabase table and API access

The website uses your existing table and columns, plus one small addition to store each visitor's chosen ornament color:

- Table: `public.christmas_contributions`
- `id`, `name`, `wish`, `ornament`, `created_at`
- Additional column: `color`

Your original SQL did not include a color column. Before publishing, open **Supabase → SQL Editor → New query**, paste this one-time update, and click **Run**:

```sql
ALTER TABLE public.christmas_contributions
ADD COLUMN IF NOT EXISTS color TEXT NOT NULL DEFAULT '#e45d65';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'valid_ornament_color'
      AND conrelid = 'public.christmas_contributions'::regclass
  ) THEN
    ALTER TABLE public.christmas_contributions
    ADD CONSTRAINT valid_ornament_color
    CHECK (color ~ '^#[0-9A-Fa-f]{6}$');
  END IF;
END $$;
```

This is safe to run on the existing table. Existing contributions receive the default berry-red color. The website then saves and reads each selected color along with the ornament type.

The page reads contributions with `SELECT` and adds a contribution with `INSERT`. It does not update or delete records.

Your supplied SQL grants `SELECT` and `INSERT` to the `anon` role and creates matching RLS policies. In the Supabase dashboard, also check **Project Settings → API → Exposed schemas** and confirm `public` is exposed. Ensure the table is available through the Data API.

## 3. Publish with GitHub Pages

1. Open your GitHub repository.
2. Choose **Add file → Upload files**.
3. Upload `index.html`, `style.css`, `script.js`, `config.js`, and `README.md` from this project. Upload the files themselves to the repository's top level, not inside another folder.
4. Scroll down and click **Commit changes**.
5. In the repository, open **Settings → Pages**.
6. Under **Build and deployment**, choose **Deploy from a branch**.
7. Select branch `main` (or the branch you use) and folder `/ (root)`.
8. Click **Save**.
9. Wait for GitHub Pages to publish, then open the website URL shown on the Pages settings screen.

## 4. Test the website

1. Open the published website.
2. Add a test name and wish, choose an ornament and color, then submit.
3. Confirm that the success message appears and the new ornament and wish show on the page.
4. Refresh the page. The wish should still be there.
5. Open the website in another browser or private window and confirm that the same wish is visible.

## Important notes

- The form checks the same name and wish length limits as your SQL constraints.
- Existing rows are displayed even if they were added before this website.
- New rows appear for other visitors after the next refresh (the page refreshes its list every 30 seconds).
- The additional SQL update above adds persistent color storage. Run it before publishing this version.
- Since the site permits anonymous public submissions, anyone can submit content. Your RLS policies prevent anonymous updates and deletes, but they do not provide spam protection or identity verification. Consider adding a CAPTCHA or rate limiting if the site receives abuse.
- Google Fonts and the Supabase JavaScript library load from external CDNs, so visitors need an internet connection.
