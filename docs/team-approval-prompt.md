# Team sign-in approval: what to ask the admin.zaqsa.com chat

Paste the block below into the chat that looks after `admin.zaqsa.com`. Do not paste any key or password back here.

```
The restaurant product needs the same team sign-in approval step the School product uses.
Please describe, without any secrets or keys:
1. Which Firebase project holds the `login_requests` collection.
2. The fields of one `login_requests` document, and which values mean pending, approved, rejected and expired.
3. How the code is made: who creates the request, where the code is shown, how long it works, and whether it is stored hashed.
4. How the School server checks it (client SDK or Admin SDK), and what the smallest access for a second product would be.
Do not change the School project, its rules or its data for this.
```

Until this is wired, ZAQSA team sign-in stays blocked in production.
