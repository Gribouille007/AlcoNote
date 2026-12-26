// Database management for AlcoNote PWA
// Using Dexie.js for IndexedDB operations

// Stable, globally-unique id for a drink. Used as the shared-record key so a
// drink keeps the same identity across devices/users (Dexie ++id is local and
// would collide between people). Falls back to a time+random id where
// crypto.randomUUID is unavailable.
function genUid() {
    try {
        if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    } catch (e) { /* ignore */ }
    return 'uid-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

// Forme canonique d'un nom de catégorie : trim + normalisation Unicode NFC.
// DOIT rester identique à `canonicalCat` (proto/shared.jsx). Toute recherche /
// cascade de catégorie dans ce fichier matche canoniquement : deux chaînes qui
// ne diffèrent que par des espaces ou la composition des accents (« Bière » en
// NFD vs NFC) désignent la MÊME catégorie. Un equals() exact ratait ces
// lignes → renommages/cascades qui « ne marchent pas » pour certaines
// catégories seulement (bug historique).
function canonicalName(name) {
    return String(name == null ? '' : name).trim().normalize('NFC');
}

// ── Lectures rapides ──────────────────────────────────────────────
// Lire la table par clé primaire (`toArray()` → getAll natif, un seul aller-
// retour) puis trier/filtrer en JS est ~3,5× plus rapide qu'un parcours par
// curseur (`orderBy(index).reverse()`, `.filter()`), qui paie un aller-retour
// IndexedDB PAR enregistrement (mesuré : 1 500 boissons, CPU ×6 — 40 ms
// contre 130-175 ms). Ces lectures tournent au boot et après CHAQUE écriture.

// Rang de type d'une clé IndexedDB valide (ordre de la spec : number < Date
// < string) ; -1 = pas une clé indexable (absente de l'index `date`).
function _idbKeyRank(k) {
    if (typeof k === 'number') return Number.isNaN(k) ? -1 : 0;
    if (k instanceof Date) return Number.isNaN(k.getTime()) ? -1 : 1;
    if (typeof k === 'string') return 2;
    return -1;
}
// Même résultat que `orderBy('date').reverse().toArray()` : boissons dont la
// date est une clé valide, date décroissante puis id décroissant (ordre
// inverse d'un index IndexedDB : clé, puis clé primaire).
function sortDrinksByDateDesc(drinks) {
    return drinks
        .filter(d => d && _idbKeyRank(d.date) >= 0)
        .sort((a, b) => {
            const ra = _idbKeyRank(a.date), rb = _idbKeyRank(b.date);
            if (ra !== rb) return rb - ra;
            const va = ra === 1 ? a.date.getTime() : a.date;
            const vb = rb === 1 ? b.date.getTime() : b.date;
            if (va !== vb) return va < vb ? 1 : -1;
            return b.id - a.id;
        });
}

class AlcoNoteDB extends Dexie {
    constructor() {
        super('AlcoNoteDB');

        // Define database schema - Version 1
        this.version(1).stores({
            categories: '++id, name, drinkCount, createdAt, updatedAt',
            drinks: '++id, name, category, quantity, unit, alcoholContent, date, time, location, barcode, createdAt, updatedAt',
            settings: 'key, value, updatedAt'
        });

        // Version 2 - Add BAC records tracking
        this.version(2).stores({
            categories: '++id, name, drinkCount, createdAt, updatedAt',
            drinks: '++id, name, category, quantity, unit, alcoholContent, date, time, location, barcode, createdAt, updatedAt',
            settings: 'key, value, updatedAt',
            bacRecords: '++id, bacValue, timestamp, date, drinkCount, createdAt'
        });

        // Version 3 - Add drink ratings
        this.version(3).stores({
            categories: '++id, name, drinkCount, createdAt, updatedAt',
            drinks: '++id, name, category, quantity, unit, alcoholContent, date, time, location, barcode, createdAt, updatedAt',
            settings: 'key, value, updatedAt',
            bacRecords: '++id, bacValue, timestamp, date, drinkCount, createdAt',
            drinkRatings: 'drinkName, rating, updatedAt'
        });

        // Version 4 - Drop the orphaned bacRecords store. It was never
        // written (no addBACRecord call path), and BAC "records" are derived
        // client-side from drinks in the Stats tab. Only this empty store is
        // deleted; all other tables are carried forward unchanged, so no
        // user data is lost.
        this.version(4).stores({
            bacRecords: null
        });

        // Version 5 — friends-sharing support. PURELY ADDITIVE: we only add a
        // `uid` index to `drinks` and three new tables. No existing table is
        // dropped/renamed/rewritten, so no user data is lost.
        //   - drinks.uid     : stable global id (backfilled below)
        //   - sharedPool     : READ-ONLY copy of other members' shared drinks.
        //                      The sync engine writes ONLY here, never into the
        //                      user's own drinks/categories/ratings/settings.
        //   - shareOutbox    : pending outbound mutations (offline-safe queue)
        //   - backups        : safety snapshots (a full v4 export is written
        //                      here before the migration touches anything)
        this.version(5).stores({
            drinks: '++id, uid, name, category, quantity, unit, alcoholContent, date, time, location, barcode, createdAt, updatedAt',
            sharedPool: 'uid, groupId, authorId, tsUtc, updatedAt, deleted',
            shareOutbox: '++id, uid, op, queuedAt',
            backups: '++id, createdAt'
        }).upgrade(async (tx) => {
            // 1) Safety net: snapshot all v4 data BEFORE modifying anything.
            try {
                const [categories, drinks, settings, drinkRatings] = await Promise.all([
                    tx.table('categories').toArray(),
                    tx.table('drinks').toArray(),
                    tx.table('settings').toArray(),
                    tx.table('drinkRatings').toArray()
                ]);
                const snapshot = {
                    version: '1.0',
                    exportDate: new Date().toISOString(),
                    reason: 'pre-v5-migration',
                    categories, drinks, settings, drinkRatings
                };
                await tx.table('backups').add({
                    createdAt: new Date(),
                    label: 'pre-v5',
                    json: JSON.stringify(snapshot)
                });
                // 2) Backfill a stable uid on every existing drink (idempotent).
                await tx.table('drinks').toCollection().modify((d) => {
                    if (!d.uid) d.uid = genUid();
                });
            } catch (e) {
                // Abort the migration rather than proceed in a half-migrated
                // state; Dexie will roll back the version bump.
                console.error('v5 migration failed:', e);
                throw e;
            }
        });

        // Version 6 — cahier des charges v4. PUREMENT ADDITIVE : une table
        // `events` (repas, grignotage, vomi ; mesure d'éthylotest au lot 5) et
        // le champ non indexé `drinks.endedAt` (fin de consommation : absent =
        // ancienne entrée, bolus ; null = boisson en cours ; ISO = finie).
        // Snapshot complet dans `backups` AVANT la migration.
        this.version(6).stores({
            events: '++id, uid, type, at, updatedAt'
        }).upgrade(async (tx) => {
            try {
                const [categories, drinks, settings, drinkRatings] = await Promise.all([
                    tx.table('categories').toArray(),
                    tx.table('drinks').toArray(),
                    tx.table('settings').toArray(),
                    tx.table('drinkRatings').toArray()
                ]);
                await tx.table('backups').add({
                    createdAt: new Date(),
                    label: 'pre-v6',
                    json: JSON.stringify({
                        version: '1.0', exportDate: new Date().toISOString(), reason: 'pre-v6-migration',
                        categories, drinks, settings, drinkRatings
                    })
                });
            } catch (e) {
                console.error('v6 migration failed:', e);
                throw e;
            }
        });

        // Version 7 — sauvegarde en ligne différentielle (cahier v4 § 6).
        // PUREMENT ADDITIVE : deux tables propres à l'appareil, hors export :
        //   - backupOutbox : enregistrements à envoyer (`key` = kind|uid, op
        //                    upsert/delete), supprimés après l'accusé du serveur ;
        //   - backupSent   : empreinte de ce que le serveur a reçu (`key` → hash),
        //                    base du différentiel et du contrôle de cohérence.
        // Aucune donnée existante n'est touchée : pas de snapshot nécessaire.
        this.version(7).stores({
            backupOutbox: '++id, &key, kind',
            backupSent: 'key, kind'
        });

        // Version 8 — compagnons de soirée (cahier v4 § 8). PUREMENT ADDITIVE :
        // table `people` (contact libre ou ami du partage, `friendAuthorId`) ;
        // `drinks.with` (tableau d'uid de `people`, non indexé) n'a pas besoin
        // de schéma. Aucune donnée existante touchée : pas de snapshot.
        this.version(8).stores({
            people: '++id, uid, name, friendAuthorId, updatedAt'
        });

        // Add hooks for automatic timestamps.
        // Hooks 'updating' : Dexie 3 IGNORE toute mutation de l'argument
        // `modifications` — il faut RENVOYER les modifications additionnelles.
        // Bug historique : `modifications.updatedAt = …` ne faisait rien, une
        // boisson modifiée gardait son updatedAt de création → le partage
        // (delta sur updatedAt) ne republiait JAMAIS une correction (« 20
        // EcoCup » corrigé en « 20 cL » : les amis gardaient le taux énorme).
        this.categories.hook('creating', function (primKey, obj, trans) {
            obj.createdAt = new Date();
            obj.updatedAt = new Date();
        });

        this.categories.hook('updating', function (modifications, primKey, obj, trans) {
            return { updatedAt: new Date() };
        });

        this.drinks.hook('creating', function (primKey, obj, trans) {
            obj.createdAt = new Date();
            obj.updatedAt = new Date();
        });

        this.drinks.hook('updating', function (modifications, primKey, obj, trans) {
            return { updatedAt: new Date() };
        });

        this.settings.hook('creating', function (primKey, obj, trans) {
            obj.updatedAt = new Date();
        });

        this.settings.hook('updating', function (modifications, primKey, obj, trans) {
            return { updatedAt: new Date() };
        });

        this.events.hook('creating', function (primKey, obj, trans) {
            obj.updatedAt = new Date();
        });

        this.events.hook('updating', function (modifications, primKey, obj, trans) {
            return { updatedAt: new Date() };
        });

        this.people.hook('creating', function (primKey, obj, trans) {
            obj.updatedAt = new Date();
        });

        this.people.hook('updating', function (modifications, primKey, obj, trans) {
            return { updatedAt: new Date() };
        });

        this.drinkRatings.hook('creating', function (primKey, obj, trans) {
            obj.updatedAt = new Date();
        });

        this.drinkRatings.hook('updating', function (modifications, primKey, obj, trans) {
            return { updatedAt: new Date() };
        });
    }
}

// Initialize database
const db = new AlcoNoteDB();

// Ancien format chiffré (export de décembre 2026) : l'export est redevenu un
// JSON en clair, mais un fichier chiffré déjà produit reste importable.
const BACKUP_FORMAT = 'AlcoNote-AES-GCM-v1';

async function backupKey(password, salt) {
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password),
        'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
        { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt },
        material, { name: 'AES-GCM', length: 256 }, false, ['decrypt']
    );
}

async function readBackup(json, password) {
    const data = JSON.parse(json);
    if (!data.format) return data; // JSON historique ou export personnel
    if (data.format !== BACKUP_FORMAT || !password) throw new Error(t('sauvegardeChiffreeInvalide'));
    const decode = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
    const salt = decode(data.salt), iv = decode(data.iv);
    if (salt.length !== 16 || iv.length !== 12) throw new Error(t('sauvegardeChiffreeInvalide'));
    const key = await backupKey(password, salt);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, decode(data.ciphertext));
    return JSON.parse(new TextDecoder().decode(plain));
}

// Database operations class
// Structure minimale d'un export / snapshot restaurable (validée avant écriture).
function isBackupData(data) {
    const rows = (items, key) => Array.isArray(items) && items.every(row =>
        row && typeof row[key] === 'string' && row[key].trim());
    return !!data?.version && rows(data.categories, 'name') && rows(data.drinks, 'name') &&
        (data.settings == null || rows(data.settings, 'key')) &&
        (data.drinkRatings == null || rows(data.drinkRatings, 'drinkName')) &&
        (data.events == null || rows(data.events, 'type')) &&
        (data.people == null || rows(data.people, 'name'));
}

function parseBackupJson(json) {
    try { return JSON.parse(json); } catch (e) { return null; }
}

function summarizeBackup(row) {
    const data = parseBackupJson(row.json);
    const valid = isBackupData(data);
    const dates = valid ? data.drinks.map(d => d.date).filter(d => typeof d === 'string').sort() : [];
    return {
        id: row.id, label: row.label || '', createdAt: new Date(row.createdAt), valid,
        drinks: valid ? data.drinks.length : 0,
        categories: valid ? data.categories.length : 0,
        ratings: valid ? (data.drinkRatings || []).length : 0,
        firstDate: dates[0] || null, lastDate: dates[dates.length - 1] || null,
    };
}

class DatabaseManager {
    constructor() {
        this.db = db;
        this.initializeDefaultData();
        // Best-effort, sans invite dans la plupart des navigateurs : marquer
        // l'origine comme persistante protège IndexedDB de l'éviction.
        this.ensurePersistentStorage();
    }

    // ── Durabilité du stockage ────────────────────────────────────────────
    // Demande au navigateur de marquer l'origine PERSISTANTE : sans ce flag,
    // IndexedDB reste du stockage « best-effort » que le navigateur peut
    // évincer sous pression disque (= perte totale des données locales,
    // silencieuse). Avec le flag, les données ne sont supprimées que par une
    // action explicite de l'utilisateur. L'accord dépend de l'« engagement »
    // (PWA installée, visites répétées) — d'où le re-essai à chaque boot tant
    // que ce n'est pas accordé. Aucune interaction visible sur Chrome/Android.
    async ensurePersistentStorage() {
        try {
            if (typeof navigator === 'undefined' || !navigator.storage ||
                typeof navigator.storage.persist !== 'function') {
                return { supported: false, persisted: false };
            }
            const already = typeof navigator.storage.persisted === 'function'
                ? await navigator.storage.persisted() : false;
            if (already) return { supported: true, persisted: true };
            const granted = await navigator.storage.persist();
            return { supported: true, persisted: !!granted };
        } catch (error) {
            return { supported: false, persisted: false };
        }
    }

    // ── Snapshot automatique périodique ───────────────────────────────────
    // Filet de sécurité supplémentaire (règle « zéro perte ») : au plus un
    // snapshot complet des tables perso par `intervalMs` (24 h par défaut),
    // écrit dans la table `backups` avec le label 'auto'. Rétention : seuls
    // les `keep` snapshots 'auto' les plus récents sont conservés — les
    // snapshots de migration ('pre-v5', 'pre-normalize-categories'…) ne sont
    // JAMAIS purgés par cette rotation. Une base vide ne produit pas de
    // snapshot (rien à protéger, et on n'écrase pas la rotation avec du vide).
    async maybeAutoBackup({ intervalMs = 24 * 3600 * 1000, keep = 5 } = {}) {
        try {
            const last = Number(await this.getSetting('backup.lastAutoAt')) || 0;
            if (Date.now() - last < intervalMs) return false;
            const [categories, drinks, settings, drinkRatings] = await Promise.all([
                this.db.categories.toArray(),
                this.db.drinks.toArray(),
                this.db.settings.toArray(),
                this.db.drinkRatings.toArray()
            ]);
            if (drinks.length === 0 && categories.length === 0) {
                await this.setSetting('backup.lastAutoAt', Date.now());
                return false;
            }
            await this.db.backups.add({
                createdAt: new Date(),
                label: 'auto',
                json: JSON.stringify({
                    version: '1.0',
                    exportDate: new Date().toISOString(),
                    reason: 'auto-backup',
                    categories, drinks, settings, drinkRatings
                })
            });
            const all = await this.db.backups.toArray();
            const autos = all.filter(b => b.label === 'auto').sort((a, b) => a.id - b.id);
            if (autos.length > keep) {
                await this.db.backups.bulkDelete(autos.slice(0, autos.length - keep).map(b => b.id));
            }
            await this.setSetting('backup.lastAutoAt', Date.now());
            return true;
        } catch (error) {
            console.error('Error creating auto backup:', error);
            return false;
        }
    }

    // Initialize default settings if database is empty
    async initializeDefaultData() {
        try {
            // Initialize default settings only
            const settings = await this.db.settings.toArray();
            if (settings.length === 0) {
                await this.initializeDefaultSettings();
            }
        } catch (error) {
            console.error('Error initializing default data:', error);
        }
    }

    async initializeDefaultSettings() {
        const defaultSettings = [
            { key: 'userWeight', value: null },
            { key: 'userGender', value: null },
            { key: 'notifications', value: true },
            { key: 'theme', value: 'light' },
            { key: 'language', value: 'fr' }
        ];

        await this.db.settings.bulkAdd(defaultSettings);
    }

    // Category operations
    async getAllCategories() {
        try {
            return await this.db.categories.orderBy('drinkCount').reverse().toArray();
        } catch (error) {
            console.error('Error getting categories:', error);
            return [];
        }
    }

    async getCategoryById(id) {
        try {
            return await this.db.categories.get(id);
        } catch (error) {
            console.error('Error getting category by ID:', error);
            return null;
        }
    }

    async getCategoryByName(name) {
        try {
            // Recherche exacte (indexée) d'abord, puis repli CANONIQUE : une
            // ligne dont le nom ne diffère que par la normalisation Unicode
            // ou des espaces reste trouvable. Retourne `undefined` si absente
            // (contrat historique de `.first()`).
            let exact;
            try { exact = await this.db.categories.where('name').equals(name).first(); } catch (_) { /* clé invalide */ }
            if (exact) return exact;
            const key = canonicalName(name);
            if (!key) return undefined;
            const all = await this.db.categories.toArray();
            return all.find(c => canonicalName(c.name) === key);
        } catch (error) {
            console.error('Error getting category by name:', error);
            return null;
        }
    }

    async addCategory(categoryData) {
        try {
            // Trim before duplicate check so " Bière" and "Bière" aren't
            // treated as distinct rows (renameCategory already trims).
            const name = (categoryData.name || '').trim();
            if (!name) {
                throw new Error(t('leNomDeCategorieEst'));
            }
            const existingCategory = await this.getCategoryByName(name);
            if (existingCategory) {
                throw new Error(t('uneCategorieAvecCeNom'));
            }

            const categoryToAdd = {
                name,
                drinkCount: 0
            };

            const id = await this.db.categories.add(categoryToAdd);
            return await this.getCategoryById(id);
        } catch (error) {
            console.error('Error adding category:', error);
            throw error;
        }
    }

    async updateCategory(id, updates) {
        try {
            await this.db.categories.update(id, updates);
            return await this.getCategoryById(id);
        } catch (error) {
            console.error('Error updating category:', error);
            throw error;
        }
    }

    async deleteCategory(id) {
        try {
            // Get category name first
            const category = await this.getCategoryById(id);
            if (!category) {
                throw new Error(t('categorieNonTrouvee'));
            }

            // Check if category has drinks (canonical match on the name)
            const key = canonicalName(category.name);
            const drinksInCategory = (await this._drinksInCanonicalCategory(key)).length;
            if (drinksInCategory > 0) {
                throw new Error(t('impossibleDeSupprimerUneCategorie'));
            }

            await this.db.categories.delete(id);
            return true;
        } catch (error) {
            console.error('Error deleting category:', error);
            throw error;
        }
    }

    async updateCategoryDrinkCount(categoryName) {
        try {
            const category = await this.getCategoryByName(categoryName);
            if (category) {
                // Compte CANONIQUE : les boissons dont la chaîne catégorie a
                // dérivé (NFD, espaces) comptent pour leur vraie catégorie.
                const key = canonicalName(category.name);
                const drinkCount = (await this._drinksInCanonicalCategory(key)).length;
                await this.updateCategory(category.id, { drinkCount });
            }
        } catch (error) {
            console.error('Error updating category drink count:', error);
        }
    }

    async renameCategory(oldName, newName) {
        try {
            const trimmedOld = (oldName || '').trim();
            const trimmedNew = (newName || '').trim();
            if (!trimmedNew) {
                throw new Error(t('leNouveauNomDeCategorie'));
            }
            if (trimmedOld === trimmedNew) {
                return true;
            }
            const category = await this.getCategoryByName(trimmedOld);
            if (!category) {
                throw new Error(t('categorieNonTrouvee'));
            }
            // Renommer « Bière  » en « Bière » (même ligne, à la casse ou la
            // normalisation près) est légitime — seul un VRAI doublon (une
            // AUTRE ligne portant déjà ce nom) bloque le renommage.
            const existing = await this.getCategoryByName(trimmedNew);
            if (existing && existing.id !== category.id) {
                throw new Error(t('uneCategorieAvecCeNom'));
            }

            // Transaction : renomme la ligne et cascade sur les boissons par
            // correspondance CANONIQUE — un equals() exact ratait celles dont
            // la chaîne catégorie diffère par la normalisation Unicode ou des
            // espaces (elles restaient orphelines sous l'ancien nom, faisant
            // « réapparaître » la catégorie renommée).
            const oldKey = canonicalName(category.name);
            await this.db.transaction('rw', this.db.categories, this.db.drinks, async () => {
                await this.db.categories.update(category.id, { name: trimmedNew });
                await this.db.drinks.filter(d => canonicalName(d.category) === oldKey).modify({ category: trimmedNew });
            });

            // Update drink counts for new name
            await this.updateCategoryDrinkCount(trimmedNew);
            return true;
        } catch (error) {
            console.error('Error renaming category:', error);
            throw error;
        }
    }

    // Boissons dont la catégorie correspond CANONIQUEMENT à `key` (déjà passée
    // par canonicalName), dans l'ordre des id. Lecture par clé primaire +
    // filtre JS (cf. « Lectures rapides ») — jamais un `.filter()` curseur.
    async _drinksInCanonicalCategory(key) {
        const all = await this.db.drinks.toArray();
        return all.filter(d => canonicalName(d.category) === key);
    }

    // Drink operations
    async getAllDrinks() {
        try {
            // Plus récentes d'abord (cf. sortDrinksByDateDesc — même ordre que
            // l'ancien orderBy('date').reverse(), sans parcours par curseur).
            return sortDrinksByDateDesc(await this.db.drinks.toArray());
        } catch (error) {
            console.error('Error getting drinks:', error);
            return [];
        }
    }

    async getDrinkById(id) {
        try {
            return await this.db.drinks.get(id);
        } catch (error) {
            console.error('Error getting drink by ID:', error);
            return null;
        }
    }

    async getDrinksByCategory(category) {
        try {
            // Correspondance canonique (cf. canonicalName) : ne rate jamais
            // une boisson dont la chaîne catégorie a dérivé (NFD, espaces).
            const key = canonicalName(category);
            return await this._drinksInCanonicalCategory(key);
        } catch (error) {
            console.error('Error getting drinks by category:', error);
            return [];
        }
    }

    async getDrinksByName(name) {
        try {
            return await this.db.drinks.where('name').equals(name).toArray();
        } catch (error) {
            console.error('Error getting drinks by name:', error);
            return [];
        }
    }

    // Une opération de famille doit réussir en entier. Recompter une seule
    // fois évite une lecture complète de l'historique pour chaque entrée.
    async runDrinkBatch(write) {
        const { drinks, categories } = this.db;
        return this.db.transaction('rw', drinks, categories, async () => {
            const affected = new Set();
            const result = await write(affected);
            if (!affected.size) return result;
            const counts = new Map();
            for (const row of await drinks.toArray()) {
                const key = canonicalName(row.category);
                counts.set(key, (counts.get(key) || 0) + 1);
            }
            for (const category of await categories.toArray()) {
                const key = canonicalName(category.name);
                if (affected.has(key)) {
                    await categories.update(category.id, { drinkCount: counts.get(key) || 0 });
                }
            }
            return result;
        });
    }

    async addDrink(drinkData, affected = null) {
        try {
            // Convert quantity based on unit — MUST mirror `toCl` (shared.jsx):
            // EcoCup ×25, L ×100, mL ÷10, sinon déjà en cL. Comparaison
            // insensible à la casse comme `toCl` (les stats recalculent via
            // `toCl`, mais ce champ stocké est exporté/partagé : il doit dire
            // la même chose).
            const unitLc = String(drinkData.unit || '').toLowerCase();
            let quantityInCL = drinkData.quantity;
            if (unitLc === 'ecocup') {
                quantityInCL = drinkData.quantity * 25; // EcoCup = 25cL each
            } else if (unitLc === 'l') {
                quantityInCL = drinkData.quantity * 100; // Convert L to cL
            } else if (unitLc === 'ml') {
                quantityInCL = drinkData.quantity / 10; // Convert mL to cL
            }

            const drinkToAdd = {
                uid: drinkData.uid || genUid(),
                name: drinkData.name,
                category: drinkData.category,
                quantity: drinkData.quantity,
                unit: drinkData.unit,
                quantityInCL: quantityInCL,
                alcoholContent: drinkData.alcoholContent || 0,
                date: drinkData.date,
                time: drinkData.time,
                location: drinkData.location || null,
                barcode: drinkData.barcode || null,
                // Prix payé pour CETTE entrée (€). null = inconnu. La référence
                // de famille vit en settings (price.ref.*), pas ici.
                price: drinkData.price != null ? drinkData.price : null,
                // Provenance du prix : true = prix personnalisé (jamais écrasé
                // par un changement de prix de référence) ; false/absent = au
                // prix de référence de la famille (suit les cascades de réf.).
                priceIsCustom: drinkData.priceIsCustom === true
            };
            // Fin de consommation (v6) : null = en cours, ISO = finie. Absent =
            // bolus au début (anciennes entrées, imports).
            if (drinkData.endedAt !== undefined) drinkToAdd.endedAt = drinkData.endedAt;
            // Compagnons (v8) : uid de `people`. Absent = seul·e.
            if (Array.isArray(drinkData.with) && drinkData.with.length) drinkToAdd.with = drinkData.with.slice();

            const id = await this.db.drinks.add(drinkToAdd);

            // Update category drink count
            if (affected) affected.add(canonicalName(drinkData.category));
            else await this.updateCategoryDrinkCount(drinkData.category);

            return await this.getDrinkById(id);
        } catch (error) {
            console.error('Error adding drink:', error);
            throw error;
        }
    }

    async updateDrink(id, updates, affected = null) {
        try {
            const oldDrink = await this.getDrinkById(id);
            if (!oldDrink) {
                throw new Error(t('boissonNonTrouvee'));
            }

            // Convert quantity based on unit if quantity or unit is being updated
            if (updates.quantity !== undefined || updates.unit !== undefined) {
                const quantity = updates.quantity !== undefined ? updates.quantity : oldDrink.quantity;
                const unit = updates.unit !== undefined ? updates.unit : oldDrink.unit;

                // Même conversion que addDrink / `toCl` (shared.jsx).
                const unitLc = String(unit || '').toLowerCase();
                let quantityInCL = quantity;
                if (unitLc === 'ecocup') {
                    quantityInCL = quantity * 25;
                } else if (unitLc === 'l') {
                    quantityInCL = quantity * 100;
                } else if (unitLc === 'ml') {
                    quantityInCL = quantity / 10;
                }
                updates.quantityInCL = quantityInCL;
            }

            await this.db.drinks.update(id, updates);

            // Update category drink counts if category changed
            if (updates.category && updates.category !== oldDrink.category) {
                if (affected) {
                    affected.add(canonicalName(oldDrink.category));
                    affected.add(canonicalName(updates.category));
                } else {
                    await this.updateCategoryDrinkCount(oldDrink.category);
                    await this.updateCategoryDrinkCount(updates.category);
                }
            }

            return await this.getDrinkById(id);
        } catch (error) {
            console.error('Error updating drink:', error);
            throw error;
        }
    }

    // Une géolocalisation tardive ne doit pas écraser une édition ou un import.
    async updateLocationIfUnchanged(id, uid, previous, location) {
        return this.db.transaction('rw', this.db.drinks, async () => {
            const row = await this.db.drinks.get(id);
            if (!row || row.uid !== uid ||
                JSON.stringify(row.location ?? null) !== JSON.stringify(previous ?? null)) return false;
            return !!(await this.db.drinks.update(id, { location }));
        });
    }

    async deleteMatchingDrinks(matches) {
        return this.runDrinkBatch(async affected => {
            const rows = sortDrinksByDateDesc(await this.db.drinks.toArray()).filter(matches);
            for (const row of rows) affected.add(canonicalName(row.category));
            await this.db.drinks.bulkDelete(rows.map(row => row.id));
            return rows;
        });
    }

    async deleteDrink(id) {
        try {
            const drink = await this.getDrinkById(id);
            if (!drink) {
                throw new Error(t('boissonNonTrouvee'));
            }

            await this.db.drinks.delete(id);

            // Update category drink count
            await this.updateCategoryDrinkCount(drink.category);

            return true;
        } catch (error) {
            console.error('Error deleting drink:', error);
            throw error;
        }
    }

    // ── Événements (repas, grignotage, vomi) ─────────────────────────────
    // `at` : ISO de l'instant de l'événement. Le moteur d'alcoolémie lit les
    // repas (absorption ralentie) ; le vomi n'a aucun effet sur le taux.
    async getAllEvents() {
        try {
            const rows = await this.db.events.toArray();
            return rows.sort((a, b) => String(a.at).localeCompare(String(b.at)));
        } catch (error) {
            console.error('Error getting events:', error);
            return [];
        }
    }

    async addEvent(data) {
        const row = { uid: data.uid || genUid(), type: data.type, at: data.at, note: data.note || null };
        // Mesure d'éthylotest : valeur brute + unité de l'appareil (cahier v4 § 5.4).
        if (data.value != null) { row.value = data.value; row.unit = data.unit || null; }
        const id = await this.db.events.add(row);
        return this.db.events.get(id);
    }

    async updateEvent(id, updates) {
        await this.db.events.update(id, updates);
        return this.db.events.get(id);
    }

    async deleteEvent(id) {
        const row = await this.db.events.get(id);
        await this.db.events.delete(id);
        return row || null;
    }

    // ── Compagnons (`people`) ─────────────────────────────────────────────
    async getAllPeople() {
        try {
            const rows = await this.db.people.toArray();
            return rows.sort((a, b) => String(a.name).localeCompare(String(b.name), 'fr'));
        } catch (error) {
            console.error('Error getting people:', error);
            return [];
        }
    }

    async addPerson(data) {
        const row = { uid: data.uid || genUid(), name: String(data.name || '').trim(),
            friendAuthorId: data.friendAuthorId || null };
        if (!row.name) throw new Error(t('nomRequis'));
        const id = await this.db.people.add(row);
        return this.db.people.get(id);
    }

    async updatePerson(id, updates) {
        await this.db.people.update(id, updates);
        return this.db.people.get(id);
    }

    // Supprime la personne ET la retire de toutes les boissons (aucun uid orphelin).
    async deletePerson(id) {
        return this.db.transaction('rw', this.db.people, this.db.drinks, async () => {
            const row = await this.db.people.get(id);
            if (!row) return null;
            await this.db.people.delete(id);
            await this.db.drinks.filter(d => Array.isArray(d.with) && d.with.includes(row.uid))
                .modify(d => { d.with = d.with.filter(u => u !== row.uid); });
            return row;
        });
    }

    // Même liste de compagnons sur plusieurs boissons (page de session).
    async setDrinksCompanions(ids, uids) {
        const list = Array.isArray(uids) ? [...new Set(uids)] : [];
        await this.db.transaction('rw', this.db.drinks, async () => {
            for (const id of ids) await this.db.drinks.update(id, { with: list });
        });
    }

    // ── Sauvegarde différentielle (outbox + empreinte envoyée) ────────────
    async getBackupOutbox() {
        return (await this.db.backupOutbox.toArray()).sort((a, b) => a.id - b.id);
    }

    // Une clé déjà en file garde sa place (ordre FIFO) ; seule l'op change.
    async queueBackupOutbox(items) {
        if (!items.length) return 0;
        await this.db.transaction('rw', this.db.backupOutbox, async () => {
            const queued = new Map((await this.db.backupOutbox.toArray()).map(r => [r.key, r]));
            const now = new Date().toISOString();
            for (const it of items) {
                const row = queued.get(it.key);
                if (row) { if (row.op !== it.op) await this.db.backupOutbox.update(row.id, { op: it.op }); }
                else await this.db.backupOutbox.add({ key: it.key, kind: it.kind, uid: it.uid, op: it.op, queuedAt: now });
            }
        });
        return items.length;
    }

    async dropBackupOutbox(ids) {
        await this.db.backupOutbox.bulkDelete(ids);
    }

    async getBackupManifest() {
        return new Map((await this.db.backupSent.toArray()).map(r => [r.key, r]));
    }

    // Accusé de réception d'un lot : sortie de l'outbox ET empreinte à jour,
    // dans la même transaction (une coupure entre les deux renverrait le lot,
    // ce qui est idempotent côté serveur).
    async ackBackupBatch(ids, sent, deletedKeys) {
        await this.db.transaction('rw', this.db.backupOutbox, this.db.backupSent, async () => {
            await this.db.backupOutbox.bulkDelete(ids);
            if (sent.length) await this.db.backupSent.bulkPut(sent);
            if (deletedKeys.length) await this.db.backupSent.bulkDelete(deletedKeys);
        });
    }

    // Remplace l'empreinte par l'état réel du serveur et vide l'outbox
    // (changement de compte, restauration, écart détecté).
    async rebaseBackupManifest(rows) {
        await this.db.transaction('rw', this.db.backupOutbox, this.db.backupSent, async () => {
            await this.db.backupOutbox.clear();
            await this.db.backupSent.clear();
            if (rows.length) await this.db.backupSent.bulkPut(rows);
        });
    }

    // Settings operations
    // Lecture STRICTE : une erreur est propagée, jamais confondue avec un
    // réglage absent. Obligatoire dès que le résultat décide d'une écriture.
    async readSetting(key) {
        try {
            const setting = await this.db.settings.get(key);
            return setting ? setting.value : null;
        } catch (error) {
            console.error('Error getting setting:', error);
            throw new Error(t('baseDeDonneesIndisponible'));
        }
    }

    // Lecture pour l'AFFICHAGE : null si absent, null aussi si la lecture échoue.
    async getSetting(key) {
        try { return await this.readSetting(key); } catch { return null; }
    }

    async setSetting(key, value) {
        try {
            if (value === null || value === undefined) {
                await this.db.settings.delete(key);
            } else {
                await this.db.settings.put({ key, value });
            }
            return true;
        } catch (error) {
            console.error('Error setting setting:', error);
            return false;
        }
    }

    async getAllSettings() {
        try {
            const settings = await this.db.settings.toArray();
            const settingsObj = Object.create(null);
            settings.forEach(setting => {
                settingsObj[setting.key] = setting.value;
            });
            return settingsObj;
        } catch (error) {
            console.error('Error getting all settings:', error);
            return {};
        }
    }

    // Drink ratings operations
    async setRating(drinkName, rating) {
        try {
            await this.db.drinkRatings.put({ drinkName, rating });
            return true;
        } catch (error) {
            console.error('Error setting rating:', error);
            return false;
        }
    }

    async deleteRating(drinkName) {
        try {
            await this.db.drinkRatings.delete(drinkName);
            return true;
        } catch (error) {
            console.error('Error deleting rating:', error);
            return false;
        }
    }

    async getAllRatings() {
        try {
            return await this.db.drinkRatings.toArray();
        } catch (error) {
            console.error('Error getting all ratings:', error);
            return [];
        }
    }

    // ── Friends-sharing operations (v5) ─────────────────────────────────────
    // These touch ONLY the sharing tables (shareOutbox / sharedPool). They
    // never write to the user's own drinks/categories/ratings/settings.

    async getDrinkByUid(uid) {
        try {
            return await this.db.drinks.where('uid').equals(uid).first();
        } catch (error) {
            console.error('Error getting drink by uid:', error);
            return null;
        }
    }

    // Outbox: pending outbound mutations, drained by the sync engine.
    async addOutbox(entry) {
        try {
            return await this.db.shareOutbox.add({ ...entry, queuedAt: Date.now() });
        } catch (error) {
            console.error('Error adding to outbox:', error);
            return null;
        }
    }

    async getOutbox() {
        try {
            return await this.db.shareOutbox.orderBy('id').toArray();
        } catch (error) {
            console.error('Error reading outbox:', error);
            return [];
        }
    }

    async clearOutbox(ids) {
        try {
            await this.db.shareOutbox.bulkDelete(ids);
            return true;
        } catch (error) {
            console.error('Error clearing outbox:', error);
            return false;
        }
    }

    // sharedPool: READ-ONLY mirror of other members' shared drinks.
    async upsertSharedDrinks(records) {
        try {
            await this.db.sharedPool.bulkPut(records);
            return true;
        } catch (error) {
            console.error('Error upserting shared drinks:', error);
            return false;
        }
    }

    async getAllSharedDrinks() {
        try {
            return await this.db.sharedPool.toArray();
        } catch (error) {
            console.error('Error getting shared drinks:', error);
            return [];
        }
    }

    async deleteSharedByUids(uids) {
        try {
            await this.db.sharedPool.bulkDelete(uids);
            return true;
        } catch (error) {
            console.error('Error deleting shared drinks:', error);
            return false;
        }
    }

    async clearSharedPool() {
        try {
            await this.db.sharedPool.clear();
            return true;
        } catch (error) {
            console.error('Error clearing shared pool:', error);
            return false;
        }
    }

    async getLatestBackup() {
        try {
            return await this.db.backups.orderBy('id').last();
        } catch (error) {
            console.error('Error getting latest backup:', error);
            return null;
        }
    }

    // ── Normalisation one-time des noms de catégorie ─────────────────────────
    // Réécrit en forme canonique (trim + NFC) le nom de chaque ligne
    // `categories` et la chaîne `category` de chaque boisson, et FUSIONNE les
    // lignes categories qui se replient sur le même nom canonique (doublons
    // hérités d'anciennes versions sans trim/normalisation). Zéro perte de
    // données : snapshot complet dans `backups` AVANT toute écriture, puis
    // transaction (rollback intégral si échec). Idempotent — un second appel
    // ne trouve plus rien à faire. Les surcharges id-keyées (icône `cat.icon.
    // id.<id>` / couleur `cat.color.id.<id>`) d'une ligne fusionnée migrent
    // vers la ligne conservée si celle-ci n'en a pas.
    async normalizeCategoryData() {
        try {
            const cats = await this.db.categories.toArray();
            const drinks = await this.db.drinks.toArray();

            const catFixes = [];        // lignes à renommer { id, name }
            const byKey = new Map();    // nom canonique → ligne conservée
            const merges = [];          // doublons { loser, keeper }
            for (const c of cats) {
                const key = canonicalName(c.name);
                const keeper = byKey.get(key);
                if (!keeper) {
                    byKey.set(key, c);
                    if (c.name !== key) catFixes.push({ id: c.id, name: key });
                } else {
                    merges.push({ loser: c, keeper });
                }
            }
            const drinkFixes = [];      // boissons à réécrire { id, category }
            for (const d of drinks) {
                const key = canonicalName(d.category);
                if (d.category !== key) drinkFixes.push({ id: d.id, category: key });
            }
            if (!catFixes.length && !merges.length && !drinkFixes.length) {
                return { changed: false };
            }

            // Snapshot AVANT toute écriture (règle d'or « zéro perte »).
            await this.db.backups.add({
                createdAt: new Date(),
                label: 'pre-normalize-categories',
                json: JSON.stringify({
                    version: '1.0',
                    exportDate: new Date().toISOString(),
                    reason: 'pre-normalize-categories',
                    categories: cats,
                    drinks
                })
            });

            await this.db.transaction('rw', this.db.categories, this.db.drinks, this.db.settings, async () => {
                for (const f of catFixes) {
                    await this.db.categories.update(f.id, { name: f.name });
                }
                for (const f of drinkFixes) {
                    await this.db.drinks.update(f.id, { category: f.category });
                }
                for (const { loser, keeper } of merges) {
                    for (const prefix of ['cat.icon.id.', 'cat.color.id.']) {
                        const loserRow = await this.db.settings.get(prefix + loser.id);
                        if (loserRow && loserRow.value != null) {
                            const keeperRow = await this.db.settings.get(prefix + keeper.id);
                            if (!keeperRow || keeperRow.value == null) {
                                await this.db.settings.put({ key: prefix + keeper.id, value: loserRow.value });
                            }
                        }
                        await this.db.settings.delete(prefix + loser.id);
                    }
                    await this.db.categories.delete(loser.id);
                }
            });

            // Recompte les compteurs de boissons après coup (best-effort).
            for (const key of byKey.keys()) {
                try { await this.updateCategoryDrinkCount(key); } catch (e) { /* best-effort */ }
            }
            return { changed: true, merged: merges.length };
        } catch (error) {
            console.error('Error normalizing category data:', error);
            return { changed: false, error: true };
        }
    }

    // Data export/import
    _personalTables() {
        const { categories, drinks, settings, drinkRatings, events, people } = this.db;
        return [categories, drinks, settings, drinkRatings, events, people];
    }

    async _readPersonalTables() {
        const [categories, drinks, settings, drinkRatings, events, people] = await Promise.all(
            this._personalTables().map(table => table.toArray())
        );
        return { version: '1.0', exportDate: new Date().toISOString(), categories, drinks, settings, drinkRatings, events, people };
    }

    // JSON en clair. Les réglages `share.*` (état de partage de CET appareil)
    // restent hors du fichier : l'identité suit le compte, pas l'export.
    async exportData() {
        const data = await this.db.transaction('r', this._personalTables(), () => this._readPersonalTables());
        data.personalOnly = true;
        data.settings = data.settings.filter(row => !row.key.startsWith('share.'));
        return JSON.stringify(data, null, 2);
    }

    // Suppression explicite de la base entière, y compris les snapshots.
    // Dexie ferme la connexion et empêche les écritures tardives de la rouvrir.
    async eraseDevice() {
        const storage = window.localStorage;
        const project = window.SHARE_CONFIG?.SUPABASE_URL;
        const token = project ? 'sb-' + new URL(project).hostname.split('.')[0] + '-auth-token' : null;
        if (window.caches) {
            const names = await window.caches.keys();
            await Promise.all(names.filter(name => name.startsWith('alconote-dynamic-'))
                .map(name => window.caches.delete(name)));
        }
        await this.db.delete();
        for (const key of Object.keys(storage)) {
            if (key.startsWith('alconote.') || (token && (key === token || key.startsWith(token + '-')))) {
                storage.removeItem(key);
            }
        }
    }

    // Snapshot et remplacement partagent le même verrou, y compris entre onglets.
    async _snapshotPersonalTables(label) {
        const data = await this._readPersonalTables();
        if (!this._personalTables().some(table => data[table.name].length)) return data;
        await this.db.backups.add({
            createdAt: new Date(), label, json: JSON.stringify({ ...data, reason: label })
        });
        return data;
    }

    async _replacePersonalTables(label, write) {
        const tables = this._personalTables();
        await this.db.transaction('rw', [...tables, this.db.backups], async () => {
            const previous = await this._snapshotPersonalTables(label);
            for (const table of tables) await table.clear();
            await write(previous);
        });
        return true;
    }

    async importData(jsonData, password) {
        return this._writeBackupData(await readBackup(jsonData, password), 'pre-import');
    }

    // Valide AVANT toute écriture, puis remplace sous snapshot (abandon si le
    // snapshot échoue). Une table absente du fichier (snapshot de normalisation)
    // garde l’état courant au lieu d’être vidée.
    async _writeBackupData(data, label) {
        if (!isBackupData(data)) throw new Error(t('formatDeDonneesInvalide'));
        // Les exports antérieurs à v5 n'ont pas encore d'identité de partage.
        const drinks = data.drinks.map(d => d.uid ? d : { ...d, uid: genUid() });
        return this._replacePersonalTables(label, async previous => {
            const incoming = data.settings ?? previous.settings;
            // Le journal en clair conserve l’identité locale et l’horloge des
            // snapshots de l’appareil, lues sous le même verrou.
            const local = row => row.key.startsWith('share.') || row.key.startsWith('backup.');
            const settings = data.personalOnly
                ? incoming.filter(row => !local(row)).concat(previous.settings.filter(local))
                : incoming;
            await this.db.categories.bulkAdd(data.categories);
            await this.db.drinks.bulkAdd(drinks);
            await this.db.settings.bulkAdd(settings);
            await this.db.drinkRatings.bulkAdd(data.drinkRatings ?? previous.drinkRatings);
            // Fichier antérieur à v6 (sans `events`) : accepté, table vide.
            await this.db.events.bulkAdd((data.events || []).map(e => e.uid ? e : { ...e, uid: genUid() }));
            // Fichier antérieur à v8 (sans `people`) : accepté, table vide.
            await this.db.people.bulkAdd((data.people || []).map(p => p.uid ? p : { ...p, uid: genUid() }));
        });
    }

    // ── Sauvegardes locales (table `backups`) ─────────────────────────────
    // Résumé de chaque snapshot, plus récent d'abord. Un snapshot illisible
    // reste listé (`valid: false`) pour être signalé, jamais restauré.
    async listBackups() {
        const rows = await this.db.backups.toArray();
        return rows.sort((a, b) => b.id - a.id).map(summarizeBackup);
    }

    // Restaure un snapshot local. Comme un journal en clair, il ne touche pas à
    // l'identité de partage de l'appareil (réglages `share.*` conservés).
    async restoreBackup(id) {
        const row = await this.db.backups.get(id);
        const data = parseBackupJson(row?.json);
        if (!isBackupData(data)) throw new Error(t('sauvegardeIllisible'));
        return this._writeBackupData({ ...data, personalOnly: true }, 'pre-restore');
    }

    async clearAllData() {
        return this._replacePersonalTables('pre-clear', () => this.initializeDefaultSettings());
    }

}

// Create global database manager instance
const dbManager = new DatabaseManager();

// Export for use in other modules
window.dbManager = dbManager;
window.genUid = genUid;
window.sortDrinksByDateDesc = sortDrinksByDateDesc;
