This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
"# maseno-connect" 

## Trust and safety

Listing pages let signed-in users report a listing or its owner and block an account. Blocked accounts can be managed from the dashboard. Reporting and the moderation API require the server-side `SUPABASE_SERVICE_ROLE_KEY`. Reports are available to moderators at `/admin/reports`; configure the server-only `MODERATOR_USER_IDS` environment variable as a comma-separated list of Supabase user UUIDs. The moderator queue stays inaccessible until at least one ID is configured. Never expose the service-role key with a `NEXT_PUBLIC_` prefix.

## Lost & Found matching

AI-assisted text matching uses Google's Gemini API and requires the server-only `GEMINI_API_KEY` in the deployment environment. Create a key in [Google AI Studio](https://aistudio.google.com/apikey), add it as a Vercel Production secret, and redeploy. The matcher sends listing titles, descriptions, categories, and locations after removing common email and Kenyan phone patterns; it does not send photos or account IDs. The free tier has model and usage limits, and Google may use free-tier content to improve its products. Without the key, match requests return `503` and the listing itself is still posted. Never expose this key with a `NEXT_PUBLIC_` prefix.

## Profile photos and ID review

Apply `supabase/migrations/20261206184311_add_profile_photos_and_id_verification.sql` before deploying this feature. Profile photos are public; ID images and student admission numbers are stored privately and can be deleted from the profile editor. Student ID text is sent inline to Gemini only when the server-side `GEMINI_API_KEY` is configured; exact visible-text matches receive a clearly labeled text-match badge, not official enrollment verification. National IDs are not sent to Gemini and require a moderator review. Configure `MODERATOR_USER_IDS` with authorized Supabase user UUIDs to enable the review queue at `/admin/verifications`. Do not log, download, or share ID images.
