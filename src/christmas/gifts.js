/**
 * Gift claims for the Christmas list — end-to-end encrypted on purpose.
 *
 * The point of the feature is that family can see what has already been
 * bought without spoiling it for the person whose list it is. That person
 * owns the site and the worker, so hiding the data behind a UI toggle would
 * be theatre: he could just read the KV.
 *
 * So nothing readable ever leaves the browser. A shared family passphrase
 * derives two things — a list id that buckets the claims, and an AES-GCM key
 * that encrypts them. The worker stores opaque ciphertext under opaque hex
 * ids and can tell you nothing about either. Without the passphrase there is
 * no item name, no buyer name, not even a count you can attribute.
 *
 * The code is remembered on the device (localStorage), one per list, so a
 * relative does not have to type it again every visit. LEAVE forgets it.
 * The shopper's name is remembered once and shared by every list, so it
 * only has to be typed the first time.
 */
import { GIFTS_URL } from './gifts-config'

const enc = new TextEncoder()
const dec = new TextDecoder()

// Fixed so every family member derives the same key from the same phrase.
// Joshua's list keeps the salt it has always had, so existing claims still
// decrypt; any other list gets its own.
const saltFor = (scope) => enc.encode(`${scope || 'joshua'}-christmas-list-2026`)
const ITERATIONS = 150_000

/** Per list, so unlocking one list never quietly unlocks another. */
export const sessionKey = (scope) => (scope ? `xmas-crew-${scope}` : 'xmas-crew')

/** The shopper's name, shared by every list. */
export const NAME_KEY = 'xmas-name'

/** Storage that may not exist (private mode, blocked site data): never throws. */
export const store = {
  get(key) {
    try {
      return localStorage.getItem(key) ?? sessionStorage.getItem(key)
    } catch {
      return null
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value)
    } catch {
      /* private mode: shopping still works, it just will not be remembered */
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key)
      sessionStorage.removeItem(key)
    } catch {
      /* nothing to clear */
    }
  },
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')

const sha256Hex = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)))

const b64 = (bytes) => btoa(String.fromCharCode(...bytes))
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

/**
 * Normalised so "Reindeer", " reindeer " and "REINDEER" are one list, and so
 * anything that is not a letter or a number is ignored. Codes are plain words,
 * but they get copied out of text messages, which drags along dashes, quotes,
 * full stops and emoji ("— lantern whistle glows —"). Ignoring those leaves a
 * real code exactly as it was, so nothing already claimed moves.
 */
const normalise = (passphrase) =>
  passphrase
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/**
 * Derives the list id and encryption key. Nothing here touches the network.
 *
 * `scope` names the list being unlocked. It is mixed into the id and the
 * salt, so the same code typed on two different lists opens two separate,
 * unrelated buckets. Joshua's list predates scopes and keeps an empty one.
 */
export async function unlock(passphrase, scope = '') {
  const pass = normalise(passphrase)
  if (!pass) throw new Error('empty passphrase')

  const listId = (await sha256Hex(scope ? `list|${scope}|${pass}` : `list|${pass}`)).slice(0, 16)
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, [
    'deriveKey',
  ])
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltFor(scope), iterations: ITERATIONS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
  return { listId, key }
}

/**
 * One deterministic id per item, so claiming twice overwrites instead of
 * duplicating and unclaiming knows what to delete. Derived from the list id,
 * so it is only computable by someone who already has the passphrase.
 */
const claimId = async (listId, item) => (await sha256Hex(`claim|${listId}|${item}`)).slice(0, 16)

async function seal(key, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(value))),
  )
  const out = new Uint8Array(iv.length + ct.length)
  out.set(iv)
  out.set(ct, iv.length)
  return b64(out)
}

/** Returns null for anything that will not decrypt — a wrong phrase, or junk. */
async function unseal(key, blob) {
  try {
    const raw = unb64(blob)
    const pt = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: raw.slice(0, 12) },
      key,
      raw.slice(12),
    )
    return JSON.parse(dec.decode(pt))
  } catch {
    return null
  }
}

/**
 * True when `check` (a small value sealed with the list's real code) opens
 * with this key. Lets the page turn away a mistyped code instead of quietly
 * starting a separate, empty list under it. Guessing against it costs the
 * same slow key derivation as guessing against the claims themselves.
 */
export async function codeMatches(key, check) {
  return Boolean((await unseal(key, check))?.check)
}

export const configured = Boolean(GIFTS_URL)

/**
 * A network failure here is the ordinary case — the worker may be asleep,
 * undeployed, or blocked — so it gets a sentence rather than a stack trace.
 */
const reachable = async (url, init) => {
  let res
  try {
    res = await fetch(url, init)
  } catch {
    throw new Error('shopping list is offline — try again in a minute')
  }
  if (!res.ok) throw new Error(`shopping list is unavailable (${res.status})`)
  return res
}

/**
 * Map of slot -> { item, name, choice, at }. Throws if the worker cannot be
 * reached.
 *
 * A slot is the item id for an ordinary item, which only one person buys.
 * Items that several people can each buy one of (gift cards, clothes) get a
 * fresh slot per pick, so picks sit side by side instead of replacing each
 * other. Claims saved before slots existed carry no slot and fall back to
 * their item id, which is exactly what they were keyed by.
 */
export async function fetchClaims({ listId, key }) {
  const res = await reachable(`${GIFTS_URL}/gifts/${listId}`, { cache: 'no-store' })
  let claims = []
  try {
    ;({ claims = [] } = await res.json())
  } catch {
    throw new Error('shopping list is offline — try again in a minute')
  }

  const out = new Map()
  for (const c of claims) {
    const value = await unseal(key, c.blob)
    if (!value?.item) continue
    out.set(value.slot ?? value.item, {
      item: value.item,
      name: value.name ?? '',
      choice: value.choice ?? '',
      at: value.at ?? 0,
    })
  }
  return out
}

/** `claim` is { item, name, choice? }; `slot` is where it is stored. */
export async function setClaim({ listId, key }, slot, claim) {
  await reachable(`${GIFTS_URL}/gifts/${listId}/${await claimId(listId, slot)}`, {
    method: 'PUT',
    body: await seal(key, { ...claim, slot, at: Date.now() }),
  })
}

export async function clearClaim({ listId }, slot) {
  await reachable(`${GIFTS_URL}/gifts/${listId}/${await claimId(listId, slot)}`, {
    method: 'DELETE',
  })
}
