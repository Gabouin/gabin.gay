# The photo gallery

How to add photos to the photos page (`photos/index.html`), and how to set up the downloads.

## Every day

```sh
npm install      # only the first time
npm run photos
```

The admin opens on `http://127.0.0.1:4321`. Only this computer can reach it.

1. Drop JPEG, PNG or TIFF files on the page. They arrive as drafts.
2. Select one or more photos and fill what you want. Nothing is required. If you give a place and no folder, the folder takes the first word of the place: `Albi, France` goes in `Albi`.
3. Press **Put on the site**. The address of the photo is made from its title at this moment, then it never changes.
4. Check with **Preview the page**.
5. Press **Publish**, read the list of changes, edit the commit message and confirm. It commits only the gallery files and pushes the branch you are on. The site only changes when that branch is `main`.

By default the newest photos and folders come first. Photos with the same date stay in the order they were added. As soon as you move something by hand, your order is kept, until you press the "Default order" link.

If publishing says the branch is behind, run `git pull` and try again. The admin never fixes Git problems by itself.

## Where things are

| Where | What | On GitHub |
|---|---|---|
| `photos-library/originals/` | the original files | no |
| `photos-library/library.json` | every photo, drafts included | no |
| `photos-library/web/` | the light versions, drafts included | no |
| `photos-library/trash/` | deleted photos, empty it by hand | no |
| `images/photos/` | the light versions that are on the site | yes |
| `js/photos-data.js` | what the page shows, made by the admin | yes |

**Back up `photos-library/`.** It is not on GitHub. Without it, the admin can start again from what is on the site, but the drafts and the original files are lost.

## Downloads, with Cloudflare R2

This is optional. Without it everything works, and the Download link stays hidden.

### 1. The domain

`gabin.gay` must be **Active** in Cloudflare, in the same account as the bucket. In **DNS > Records**, keep the records of GitHub Pages on **DNS only** (grey cloud):

- 4 `A` records on `gabin.gay`: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`

If they are proxied (orange cloud), GitHub may not be able to renew its HTTPS certificate.

### 2. The bucket

1. In the Cloudflare dashboard, open **R2 Object Storage**. It asks for a payment method, even for the free plan.
2. **Create bucket**, for example `gabin-photos`, location automatic.
3. In the bucket, **Settings > Custom Domains > Add**, and enter `photos.gabin.gay`. Cloudflare adds the DNS record by itself. This one stays proxied, that is normal.
4. Leave the public development address (`r2.dev`) disabled. It has a limited rate and is not made for a real site.

### 3. A key for this bucket only

1. In **R2 Object Storage**, open **Manage API tokens** and create a token.
2. Permission: **Object Read & Write**. Not an admin one.
3. Apply it to **specific buckets only**, and choose your bucket.
4. Copy the Access Key ID and the Secret Access Key right away, the secret is only shown once.

### 4. The .env file

```sh
cp .env.example .env
```

Open `.env` in your editor and fill it:

```
R2_ACCOUNT_ID=       the Account ID shown on the R2 page
R2_BUCKET=           gabin-photos
R2_ACCESS_KEY_ID=    from step 3
R2_SECRET_ACCESS_KEY= from step 3
R2_PUBLIC_URL=       https://photos.gabin.gay
```

Git ignores `.env`. Never paste these keys in a chat, an issue or a commit. If one leaks, delete the token in Cloudflare and make a new one.

### 5. Send the originals

Restart `npm run photos`, press **Send missing originals**, then **Publish**. Then open a photo on the site and try Download.

The GPS position is removed from the copy that is sent, without compressing the image again. The other metadata (camera, date) stay in it. Your own file is not changed.

A photo that goes back to draft leaves the site, but its original stays on R2 until you press **Remove the original from R2**.
