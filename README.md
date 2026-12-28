# Money Tracker

A personal money tracker: one-tap logging, statistics, a spending calendar, budgets, shared subscriptions, lending and installments. It signs in with Google, syncs across devices through Cloud Firestore and works offline. Plain HTML, CSS and JavaScript with nothing to build.

## Setup

1. **Firebase console:** turn on **Authentication > Sign-in method > Google**.
2. Add your site's domain (for example `yourname.github.io`) under **Authentication > Settings > Authorized domains**.
3. Create a **Firestore** database in production mode.
4. In Firestore's **Rules** tab, publish these rules with your own email. Don't commit your email here.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/{document=**} {
      allow read, write: if request.auth != null
        && request.auth.uid == userId
        && request.auth.token.email == "YOUR_EMAIL@gmail.com";
    }
  }
}
```

5. **GitHub:** **Settings > Pages > Deploy from a branch**, then `main` and `/ (root)`.

To use your own Firebase project, replace the config at the top of `app.js`.

## Life Tracker

`life/` is a separate planner for classes, tasks, dates and goals. It uses the same sign-in and Firestore rules, keeps its data in `users/<your id>/life/main`, and only reads the money data to show what's left for today.

## Privacy

The Firebase config in `app.js` is meant to be public. The rules above are what stop other people reading or writing your data. A copy of your entries stays on each signed-in device until you use **Plan > Accounts > Sign out**.

Names, amounts and shared-plan members live only in your database. Don't commit backup files.

## Credits

Fonts: Montserrat and Montserrat Alternates (SIL Open Font License). The handshake icon is from Lucide (ISC).
