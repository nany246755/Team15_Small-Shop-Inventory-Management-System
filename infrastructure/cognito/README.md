# Cognito on Floci

Sign-in for all three roles uses one Cognito user pool. Floci emulates it on this computer.

Cognito proves **who** someone is. **What** they may do is decided by the backend from `app_users`,
`role_permissions` and `employee_shop_assignments`. The Cognito groups only choose the menus in the page.

## Make Floci keep its data (do this first, once)

By default Floci keeps Cognito **only in memory**: restarting Floci, Docker or the computer deletes the
pool, the app client and every user. Check with:

```powershell
docker logs floci 2>&1 | Select-String "Storage:"
```

`Storage: memory` means it forgets; `Storage: persistent` means it keeps. To switch it to persistent:

1. Check the name and settings of your Floci container. The commands below expect a container named
   `floci`, port `4566:4566` and the volume `floci-data`. If yours differ, adjust the commands.

   ```powershell
   docker ps -a --format "{{.Names}}  {{.Image}}  {{.Ports}}"
   docker inspect floci --format "{{json .HostConfig.Binds}}"
   ```

2. Stop the old one and keep it as a backup:

   ```powershell
   docker stop floci; docker rename floci floci-old
   ```

3. Start a new one with the same settings plus persistent storage (one line):

   ```powershell
   docker run -d --name floci -p 4566:4566 -v floci-data:/app/data -v /run/host-services/docker.proxy.sock:/var/run/docker.sock -e FLOCI_STORAGE_MODE=persistent floci/floci:latest /app/application "-Dquarkus.http.host=0.0.0.0" "-Dfloci.security.allow-unsafe-network-exposure=true"
   ```

4. Check that it says `Storage: persistent`:

   ```powershell
   docker logs floci 2>&1 | Select-String "Storage:"
   ```

5. Create the pool and add people again (sections below). From now on they survive restarts.
6. When signing in works, delete `floci-old` in Docker Desktop.

If the Floci website (port 4500) shows "not connected" after this, restart the `floci-aws-ui` container.

## Create the pool (once)

From the project folder, with Floci running:

```powershell
powershell -ExecutionPolicy Bypass -File infrastructure\cognito\setup-floci.ps1
```

It creates `team15-users`, the app client `team15-web` (no secret), and the groups `OWNER`,
`PRODUCT_MANAGER` and `CASHIER`. Running it again reuses what exists. Copy the printed
`VITE_COGNITO_CLIENT_ID` line into `frontend/.env.local` (copy `frontend/.env.example` first).

## Backend settings

Every Lambda checks sign-ins with the shared `backend/shared/auth/cognito.js`. Put the lines that
`setup-floci.ps1` prints into `backend/.env`:

```
COGNITO_USER_POOL_ID=<pool id>
COGNITO_CLIENT_ID=<app client id>
COGNITO_ENDPOINT=http://localhost:4566
```

`COGNITO_ENDPOINT` makes the backend check tokens against Floci instead of real AWS. Leave it out
for real AWS, and never set it in production. Restart the backend after changing `backend/.env`.

## Add people

Each teammate adds three test users to **their own** Floci, one per role. Put **your name** in the
email: everyone's users end up in the same Neon database, and the name before `@` is what the app
shows, so `cashier.nany` and `cashier.zeinab` can be told apart.

| Teammate | Owner | Product Manager | Cashier |
|---|---|---|---|
| Andro | `owner.andro@team15.test` | `pm.andro@team15.test` | `cashier.andro@team15.test` |
| Nany | `owner.nany@team15.test` | `pm.nany@team15.test` | `cashier.nany@team15.test` |
| Zeinab | `owner.zeinab@team15.test` | `pm.zeinab@team15.test` | `cashier.zeinab@team15.test` |

The commands, with `yourname` replaced by your own name (`andro`, `nany` or `zeinab`):

Owner:

```powershell
powershell -ExecutionPolicy Bypass -File infrastructure\cognito\add-user.ps1 -Email owner.yourname@team15.test -Role OWNER
```

Product Manager:

```powershell
powershell -ExecutionPolicy Bypass -File infrastructure\cognito\add-user.ps1 -Email pm.yourname@team15.test -Role PRODUCT_MANAGER
```

Cashier:

```powershell
powershell -ExecutionPolicy Bypass -File infrastructure\cognito\add-user.ps1 -Email cashier.yourname@team15.test -Role CASHIER
```

You type a temporary password (8+ characters, with a capital, a small letter and a number, for
example `Temp1234`); the person chooses their own at first sign-in. If a user already exists, the
script says so and changes nothing. If you made users with the old emails (`cashier@team15.test`),
delete them on the Floci website (Cognito, `team15-users`, Users) before adding the new ones.

Then link them to Neon (next section), or every page says the account has no role.

## Link your users to Neon (after adding people)

Signing in only proves who someone is. The backend also needs their role in `app_users`, and a
cashier needs a shop in `employee_shop_assignments`. Without that, every page says the account has
no role. Each laptop has its own Floci, so **each teammate runs this once for their own users**:

```powershell
npm --prefix backend run link-users
```

It reads the users from your Floci and shows what it would change in Neon, without changing anything.
If the list looks right, apply it:

```powershell
npm --prefix backend run link-users -- --apply
```

- It adds or updates only the users in your Floci, and never deletes anything.
- Cashiers are put in the `MAIN` shop. The Owner can move them later.
- Run it again whenever you add a person or change someone's group. Running it twice is harmless.
- It needs `DATABASE_URL`, `COGNITO_USER_POOL_ID` and `COGNITO_ENDPOINT` in `backend/.env`.
- Everyone writes to the same Neon, which is why the test emails carry your name (see the table above).

## Settings and limits

| Setting | Value | Why |
|---|---|---|
| Sign-in | Email and password (`USER_PASSWORD_AUTH`) | Simple on Floci. Real AWS should use SRP. |
| App client secret | None | A browser cannot keep a secret |
| Access and ID tokens | 60 minutes | The page renews them before they end |
| Refresh token | 12 hours, kept only until the tab closes | |
| Password | 8+ characters, capital, small letter and number | |
| Sign-up | Off: only the Owner adds people | |

Floci limits (from its documentation): refresh tokens are not rotated, and disabling a user does
not end sign-ins that already happened. Floci must keep its data between restarts, or the Cognito
IDs change and no longer match `app_users`.
