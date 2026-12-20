// Les images restent sur l'appareil. Seul le numéro validé sert à la recherche.
class ProductLookup {
    async lookup(barcode, signal) {
        let unavailable = false;
        for (const source of [this._getFromOpenFoodFacts, this._getFromUPCDatabase]) {
            if (signal?.aborted) break;
            try {
                const product = await source.call(this, barcode, signal);
                if (product) return product;
            } catch {
                unavailable = true;
            }
        }
        return { ...this._buildFallback(barcode), unavailable };
    }

    async _getJson(url, signal) {
        const ctrl = new AbortController();
        const abort = () => ctrl.abort();
        const timer = setTimeout(abort, 5500);
        signal?.addEventListener('abort', abort, { once: true });
        try {
            const response = await fetch(url, { signal: ctrl.signal });
            if (response.status === 404) return null;
            if (!response.ok) throw new Error('Service indisponible');
            return await response.json();
        } finally {
            clearTimeout(timer);
            signal?.removeEventListener('abort', abort);
        }
    }

    async _getFromOpenFoodFacts(barcode, signal) {
        // Langue de l'app (proto/i18n.jsx) : nom du produit dans cette langue d'abord.
        const lang = (window.I18N && window.I18N.lang) || 'fr';
        const data = await this._getJson(`https://world.openfoodfacts.org/api/v0/product/${encodeURIComponent(barcode)}.json?lc=${lang}`, signal);
        const product = data?.product;
        const rawName = product?.[`product_name_${lang}`] || product?.product_name_fr || product?.product_name;
        if (!data?.status || !rawName?.trim()) return null;
        const category = this._mapCategory([product.categories, rawName].join(' '));
        return {
            barcode, name: this._cleanProductName(rawName),
            brand: typeof product.brands === 'string' ? product.brands : null, source: 'openfoodfacts', category,
            alcoholContent: this._extractAlcoholContent(product),
            packageSize: product.quantity || null,
            ...this._computeServingDefaults(category),
            image: product.image_url || null, ingredients: product.ingredients_text || null
        };
    }

    async _getFromUPCDatabase(barcode, signal) {
        const data = await this._getJson(`https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(barcode)}`, signal);
        const item = data?.items?.[0];
        if (!item?.title?.trim()) return null;
        const category = this._mapCategory(item.title);
        return {
            barcode, name: this._cleanProductName(item.title),
            brand: typeof item.brand === 'string' ? item.brand : null, source: 'upcitemdb', category,
            alcoholContent: this._extractAlcoholFromTitle(item.title),
            packageSize: null, ...this._computeServingDefaults(category),
            image: null, ingredients: null
        };
    }

    _buildFallback(barcode) {
        return {
            barcode,
            name: `Produit ${barcode}`,
            brand: null,
            source: 'unknown',
            category: 'Autre',
            alcoholContent: null,
            packageSize: null,
            ...this._computeServingDefaults('Autre'),
            image: null,
            ingredients: null
        };
    }

    _computeServingDefaults(category) {
        switch (category) {
            case 'Bière':
                return { servingQuantity: 1, servingUnit: 'EcoCup' };
            case 'Vin':
                return { servingQuantity: 15, servingUnit: 'cL' };
            case 'Spiritueux':
                return { servingQuantity: 4, servingUnit: 'cL' };
            default:
                return { servingQuantity: 25, servingUnit: 'cL' };
        }
    }

    _mapCategory(text) {
        const s = String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (/\b(cocktails?|mojitos?|mixed drinks?)\b/.test(s)) return 'Cocktail';
        if (/\b(beers?|bieres?|bier|ales?|lager|stout)\b/.test(s)) return 'Bière';
        if (/\b(wines?|vins?|wijn|champagne)\b/.test(s)) return 'Vin';
        if (/\b(spirits?|spiritueux|liqueurs?|whisk(e?y|ies)|vodka|rh?um|gin|cognac|brandy|tequila)\b/.test(s)) return 'Spiritueux';
        return 'Autre';
    }

    _extractAlcoholContent(product) {
        const n = product.nutriments || {};
        const values = [product.alcohol_by_volume];
        if (!n.alcohol_unit || String(n.alcohol_unit).includes('%')) {
            values.push(n.alcohol_value, n.alcohol_100g, n.alcohol);
        }
        for (const value of values) {
            if (value == null || !String(value).trim()) continue;
            const abv = Number(String(value).replace(',', '.').replace(/\s*%.*$/, ''));
            if (Number.isFinite(abv) && abv >= 0 && abv <= 100) return abv;
        }
        return this._extractAlcoholFromTitle(product.product_name_fr || product.product_name);
    }

    _extractAlcoholFromTitle(title) {
        const match = title?.match(/\b(\d+(?:[.,]\d+)?)\s*%\s*(vol\b|abv\b)?/i);
        if (!match) return null;
        const value = Number(match[1].replace(',', '.'));
        if (value > 100) return null;
        if (match[2] || /\b(alc|alcool|abv)\b/i.test(title)) return value;
        if (value === 100 || this._mapCategory(title) === 'Autre') return null;
        return title.slice(match.index + match[0].length).trim() ? null : value;
    }

    _cleanProductName(rawName) {
        // La marque peut être indispensable pour distinguer deux boissons dans l’historique.
        let name = rawName.trim();
        name = name.replace(/\b(?:\d+\s*[x×]\s*)?\d+(?:[.,]\d+)?\s*(?:cl|ml|l|g|kg)\b/gi, '');
        if (this._extractAlcoholFromTitle(name) != null) {
            name = name.replace(/\b(?:alc\.?\s*)?\d+(?:[.,]\d+)?\s*%\s*(?:(?:vol|abv)\.?)?/i, '');
        }
        return name.replace(/^[\s–—,|/-]+|[\s–—,|/-]+$/g, '') || rawName.trim();
    }
}

window.productLookup = new ProductLookup();
