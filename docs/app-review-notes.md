# App Review notes

Two parts: the text to paste into App Store Connect, and what the founder has to do before submitting.

## 1. Paste into App Store Connect → App Review Information → Notes

> **Signing in**
> Our normal email sign-in sends a one-time code by email. For review we set up a demo account that signs in with a password instead:
>
> 1. Open the app and tap **Sign in** (on the welcome screen).
> 2. Type the demo email from the Sign-in Information fields above into the **Email** field.
> 3. A **Password** field appears for this account. Type the demo password and tap **Sign in**.
>
> Sign in with Apple and Sign in with Google also work if you prefer them.
>
> **Social accounts are optional**
> PostStreak can post to TikTok, Instagram, YouTube, LinkedIn, Facebook and Threads, but only to the creator's own accounts, which they connect themselves. You don't need to connect any account to review the app. Without one, PostStreak works fully as a writing and planning tool:
>
> - Create: get post ideas, write a script, a caption or hooks with our AI helper (Jarvis), and turn one idea into versions for several platforms (Repurpose).
> - Composer: write a post and tap **Save as draft**. Drafts show up under Create.
> - Schedule: see the posting calendar and plan a post for a day.
> - Autopilot: add a topic, keep **Review first** selected and tap **Run now**. Jarvis writes draft posts for you to review. Nothing is posted.
>
> If you skip the onboarding "Connect your creator platforms" step, tap **Skip for now**.
>
> **AI features**
> The AI features (ideas, scripts, captions, hooks, repurposing, Autopilot) send the text you type to our own server, which calls the AI model and returns the result. No AI runs on the device, and nothing is posted anywhere unless the creator connects an account and chooses to post.
>
> **Deleting the account**
> Home → tap your avatar → **Settings** → **Delete account**. This permanently deletes the account and its data on our server.

Fill in the **Sign-in Information** fields (user name and password) with the demo account from step 2 below. Do not put the password in the notes text, in the app or in this repo.

## 2. Founder checklist (before you submit)

- [ ] **Turn on email + password sign-in in Supabase.** Authentication → Providers → Email: "Enable Email provider" on. Password sign-in must be allowed (email OTP keeps working for everyone else).
- [ ] **Create the reviewer user in Supabase** with an email you control (for example a `review@` address on your domain) and a strong password. Authentication → Users → Add user → "Create new user", tick "Auto Confirm User". Sign in with it once on a test build to make sure the account is set up (age confirmation, Home loads).
- [ ] **Set `EXPO_PUBLIC_REVIEW_EMAIL` in the EAS production environment** to exactly that email:
  `eas env:create --name EXPO_PUBLIC_REVIEW_EMAIL --value <reviewer email> --environment production --visibility plaintext`
  It is only the email (it is bundled into the app, so it is not a secret). Never add the password to EAS, `.env` or the code.
- [ ] **Build a new production binary** after setting the variable (`eas build --profile production --platform ios`). EXPO_PUBLIC values are read at build time, so an older build won't show the password field.
- [ ] **Check it on the build** (TestFlight): Sign in → type the reviewer email → the Password field appears → sign in works. Type any other email → "Send me a code" as before.
- [ ] **Fill in App Store Connect**: Sign-in required = yes, user name = the reviewer email, password = the reviewer password, and paste the notes above.
- [ ] After approval you can leave it on for future reviews, or clear `EXPO_PUBLIC_REVIEW_EMAIL` and rebuild to switch the password path off. Changing the reviewer password in Supabase also locks it.

## How it works (for developers)

- `src/auth/reviewLogin.ts`: `getReviewEmail()` reads `EXPO_PUBLIC_REVIEW_EMAIL` (unset or empty = off). `isReviewEmail()` is an exact, case-insensitive match. `signInWithReviewPassword()` calls `supabase.auth.signInWithPassword` only for that email.
- `src/screens/SignInScreen.tsx`: for that one email the "Send me a code" button is replaced by a Password field and a Sign in button; any error shows under the field. Every other email is unchanged.
- `App.tsx` (`handleReviewPasswordSignIn`): on success goes to Home, like a code sign-in.
- Sign-up is unchanged: the password path is only on Sign in.
