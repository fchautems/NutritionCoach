const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {test} = require('node:test');
const {JSDOM, VirtualConsole} = require('jsdom');

const documentHtml = readFileSync(resolve(__dirname, '../app/src/main/assets/nutritioncoach.html'), 'utf8')
    .replace('<!-- nutrition-boot -->', '<script>window.nutritionOpening = 17;</script>');
const today = '2026-11-07';
const oldState = {
    profile: {name: 'Camille', sex: 'female', height: 175, weight: 78.5},
    goal: 2175,
    entries: [
        {id: 'old', date: today, name: 'Pomme', kcal: 52},
        {id: 'lunch', date: today, meal: 'lunch', name: 'Riz cuit (150 g)', kcal: 195}
    ]
};

function openApp(t, {data = structuredClone(oldState), detailed = true, day = today, withings = false,
    readWithings, pickMealPhoto, apiKey, readSteps, capture} = {}) {
    const errors = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('jsdomError', error => errors.push(error));
    const dom = new JSDOM(documentHtml, {
        url: 'https://appassets.androidplatform.net/',
        runScripts: 'dangerously',
        pretendToBeVisual: true,
        virtualConsole,
        beforeParse(window) {
            const [year, month, date] = day.split('-').map(Number);
            window.Date = class extends Date {
                constructor(...args) { super(...(args.length ? args : [year, month - 1, date, 12])); }
            };
            window.scrollTo = () => {};
            const modalOpeners = new WeakMap();
            window.HTMLDialogElement.prototype.showModal = function () {
                modalOpeners.set(this, window.document.activeElement);
                this.open = true;
                this.querySelector('[autofocus]')?.focus();
            };
            window.HTMLDialogElement.prototype.close = function () {
                this.open = false;
                modalOpeners.get(this)?.focus();
            };
            window.NutritionHost = {
                state: () => JSON.stringify(data),
                ready: opening => { window.readyOpening = opening; },
                updateInfo: () => '{"version":4,"status":"idle"}',
                saveProfile: (name, sex, height, weight) => {
                    data.profile = {name, sex, height: Number(height), weight: Number(weight)};
                    return true;
                },
                saveGoal: value => { data.goal = Number(value); return true; },
                addEntry: (date, meal, name, kcal) => {
                    data.entries.push({id: 'added', date, meal, name, kcal: Number(kcal)});
                    return true;
                },
                deleteEntry: id => {
                    const index = data.entries.findIndex(entry => entry.id === id);
                    if (index === -1) return false;
                    data.entries.splice(index, 1);
                    return true;
                }
            };
            if (apiKey) {
                window.NutritionHost.openApiKeySettings = apiKey.open;
                window.NutritionHost.hasApiKey = apiKey.has;
            }
            if (pickMealPhoto) window.NutritionHost.pickMealPhoto = pickMealPhoto;
            if (capture) Object.assign(window.NutritionHost, capture);
            if (readSteps) {
                window.NutritionHost.readSteps = (day, interactive) => readSteps(day, interactive, result => {
                    window.dispatchEvent(new window.CustomEvent('nutrition-steps', {detail: {day, ...result}}));
                });
            }
            if (withings) {
                window.NutritionHost.withingsInfo = () => JSON.stringify({
                    available: true, status: data.withingsStatus || 'idle', added: data.withingsAdded ?? 1
                });
                window.NutritionHost.importWithings = () => {
                    const notify = () => window.dispatchEvent(new window.Event('nutrition-withings'));
                    if (readWithings) {
                        readWithings(notify);
                        return;
                    }
                    data.withingsStatus = 'done';
                    data.withingsWeights = {
                        old: {id: 'old', time: Date.UTC(2026, 9, 24, 8), day: '2026-10-24', kg: 78.12},
                        latest: {id: 'latest', time: Date.UTC(2026, 10, 7, 8), day: today, kg: 76.12}
                    };
                    notify();
                };
            }
            if (detailed) {
                window.NutritionHost.saveProfileDetails = payload => {
                    const draft = JSON.parse(payload);
                    data.profile = {...data.profile, ...draft, height: Number(draft.height),
                        weight: Number(draft.weight.replace(',', '.')),
                        targetWeight: Number(draft.targetWeight.replace(',', '.'))};
                    return true;
                };
            }
        }
    });
    t.after(() => {
        dom.window.close();
        assert.deepEqual(errors, []);
    });
    assert.equal(dom.window.readyOpening, 17);
    const document = dom.window.document;
    const field = id => document.getElementById(id);
    return {
        field, data, document,
        notifyApiKey: () => dom.window.dispatchEvent(new dom.window.Event('nutrition-api-key')),
        photo: detail => dom.window.dispatchEvent(new dom.window.CustomEvent('nutrition-photo', {detail})),
        back: () => dom.window.nutritionBack(),
        visible: id => !field(id).closest('[hidden]'),
        text: id => field(id).textContent,
        click: id => field(id).click(),
        fill(id, value) {
            field(id).value = value;
            field(id).dispatchEvent(new dom.window.Event('input', {bubbles: true}));
        },
        submit: id => field(id).requestSubmit(),
        editProfile() {
            field('settings-button').click();
            field('edit-profile').click();
        }
    };
}

test('reprend le profil, le journal et l’objectif, puis persiste la date de naissance', t => {
    const app = openApp(t);
    assert.match(app.text('total'), /^247 kcal$/);
    assert.match(app.text('legacy-entries'), /Pomme/);
    assert.match(app.text('goal-button'), /2\s175 kcal/);
    assert.equal(app.visible('birthday'), false);
    app.editProfile();
    assert.equal(app.field('first-name').value, 'Camille');
    assert.equal(app.field('birth-date').value, '');
    assert.equal(app.field('weight').value, '78,5');
    assert.match(app.text('profile-bmi'), /25[.,]6/);
    app.fill('birth-date', '1988-11-07');
    assert.match(app.text('birth-age'), /38 ans/);
    app.fill('movement', 'mixed');
    app.fill('sport', 'none');
    const noSportEnergy = app.text('profile-energy');
    app.fill('sport', 'regular');
    assert.match(app.text('profile-energy'), /estimée · ≈ 2\s550 kcal\/j/);
    assert.notEqual(app.text('profile-energy'), noSportEnergy);
    assert.match(app.text('energy-goal'), /2\s175 kcal\/j se situe en dessous/);
    app.fill('weight-goal-mode', 'maintain');
    assert.match(app.text('weight-pace'), /0 kg\/semaine/);
    app.submit('profile-form');

    const reopened = openApp(t, {data: app.data});
    assert.match(reopened.text('birthday'), /Joyeux anniversaire, Camille/);
    assert.equal(reopened.visible('birthday'), true);
    reopened.click('previous');
    assert.equal(reopened.visible('birthday'), false);
    reopened.click('return-today');
    assert.match(reopened.text('total'), /^247 kcal$/);
    assert.match(reopened.text('goal-button'), /2\s175 kcal/);
    reopened.click('goal-button');
    reopened.fill('goal-input', '2230');
    reopened.submit('goal-form');
    reopened.editProfile();
    assert.equal(reopened.field('birth-date').value, '1988-11-07');
    assert.equal(reopened.field('weight-goal-mode').value, 'maintain');
    assert.match(reopened.text('energy-goal'), /2\s230 kcal\/j/);
});

test('compare les rythmes et permet de modifier une échéance serrée ou le poids cible', t => {
    const data = {...structuredClone(oldState), profile: {...oldState.profile,
        sex: 'undisclosed', birthDate: '1988-11-08', movement: 'mixed', sport: 'regular',
        weighIns: {'2026-10-24': 80.5, [today]: 78.5}}};
    const app = openApp(t, {data});
    assert.equal(app.visible('birthday'), false);
    app.editProfile();
    assert.match(app.text('birth-age'), /37 ans/);
    assert.match(app.text('profile-energy'), /≈ [\d\s]+ à [\d\s]+ kcal\/j/);
    app.fill('weight-goal-mode', 'target');
    app.fill('target-weight', '72,5');
    assert.match(app.text('weight-pace'), /Ajoute une échéance/);
    assert.equal(app.field('weight-guide').open, false);
    app.field('weight-guide').querySelector('summary').click();
    assert.equal(app.field('weight-guide').open, true);
    assert.match(app.text('weight-range'), /56[.,]7 à 76[.,]3 kg/);
    app.fill('weight-deadline', '2026-11-14');
    assert.match(app.text('weight-pace'), /−6 kg\/semaine/);
    assert.match(app.text('observed-pace'), /−1 kg\/semaine sur 14 jours.*plus vite/);
    assert.equal(app.visible('deadline-actions'), true);
    app.click('adjust-weight');
    assert.equal(app.document.activeElement.id, 'target-weight');
    app.click('postpone-deadline');
    assert.equal(app.field('weight-deadline').value, '2026-12-19');
    assert.match(app.text('observed-pace'), /proche du rythme visé/);
    assert.equal(app.visible('deadline-actions'), false);
    app.fill('weight-deadline', today);
    assert.match(app.text('pace-warning'), /déjà passée/);
    app.fill('weight-deadline', '');
    app.submit('profile-form');
    app.editProfile();
    assert.equal(app.field('target-weight').value, '72,5');
    assert.equal(app.field('weight-deadline').value, '');
});

test('garde le journal et le catalogue utilisables avec le pont de la V0.3', t => {
    const app = openApp(t, {detailed: false});
    app.editProfile();
    app.click('settings-button');
    assert.equal(app.visible('import-withings'), false);
    app.field('settings').querySelector('.close').click();
    assert.equal(app.visible('birth-date'), false);
    assert.equal(app.visible('weight-goal-mode'), false);
    app.fill('first-name', 'Camille bis');
    app.submit('profile-form');
    app.field('meals').querySelectorAll('button')[1].click();
    assert.match(app.text('meal-entries'), /Riz cuit/);
    app.fill('food-search', 'chocolat');
    app.field('food-results').querySelector('button').click();
    app.fill('grams', '20');
    app.submit('portion-form');
    assert.match(app.text('meal-entries'), /Chocolat noir/);
    app.click('back');
    assert.match(app.text('total'), /^354 kcal$/);
    assert.match(app.text('goal-button'), /2\s175 kcal/);
});

test('un premier profil peut ouvrir le journal sans date de naissance ni échéance', t => {
    const app = openApp(t, {data: {profile: null, goal: 2000, entries: []}});
    assert.equal(app.visible('profile'), true);
    app.fill('first-name', 'Camille');
    app.fill('sex', 'other');
    app.fill('height', '175');
    app.fill('weight', '78,5');
    app.fill('birth-date', '2010-11-07');
    assert.match(app.text('energy-goal'), /prévue pour les adultes/);
    app.fill('weight-goal-mode', 'target');
    assert.equal(app.visible('weight-guide'), false);
    app.fill('weight-goal-mode', '');
    app.fill('birth-date', '');
    app.submit('profile-form');
    assert.equal(app.visible('today'), true);
    assert.equal(app.visible('birthday'), false);
    assert.equal(app.data.profile.weight, 78.5);
});

test('la proposition calorique modifie le journal seulement après confirmation', t => {
    const data = {...structuredClone(oldState), profile: {...oldState.profile,
        birthDate: '1988-11-07', movement: 'mixed', sport: 'regular', goalMode: 'target', targetWeight: 73}};
    const app = openApp(t, {data});
    app.editProfile();
    assert.match(app.text('calorie-proposal-title'), /2\s300 kcal\/j/);
    app.fill('weight-deadline', '2026-11-14');
    assert.match(app.text('calorie-proposal-title'), /2\s050 kcal\/j/);
    assert.match(app.text('calorie-proposal-detail'), /ajustement est limité/);
    app.fill('weight-deadline', today);
    assert.doesNotMatch(app.text('calorie-proposal-title'), /kcal/);
    app.fill('weight-deadline', '');
    app.fill('target-weight', '55');
    assert.doesNotMatch(app.text('calorie-proposal-title'), /kcal/);
    app.fill('target-weight', '73');
    app.submit('profile-form');
    assert.equal(app.field('goal-dialog').open, true);
    assert.equal(app.field('goal-input').value, '2300');
    assert.match(app.text('goal-proposal-note'), /2\s175 kcal\/j/);
    assert.equal(app.text('goal-save'), 'Appliquer au journal');
    assert.equal(app.text('goal-cancel'), 'Garder l’objectif actuel');
    assert.equal(data.goal, 2175);
    app.field('goal-dialog').querySelector('.close').click();
    assert.equal(data.goal, 2175);
    app.editProfile();
    app.submit('profile-form');
    app.submit('goal-form');
    assert.equal(data.goal, 2300);
    assert.match(app.text('goal-button'), /2\s300 kcal/);
    assert.match(app.text('total'), /^247 kcal$/);
});

test('les portions utilisent les valeurs propres à l’état et acceptent une quantité décimale', t => {
    const app = openApp(t);
    app.field('meals').querySelectorAll('button')[1].click();
    app.fill('food-search', 'pâtes sans œufs');
    const results = app.field('food-results').querySelectorAll('button');
    assert.equal(results.length, 1);
    results[0].click();
    assert.match(app.text('weighing-state'), /Sec · avant cuisson/);
    assert.equal(app.field('grams').value, '75');
    assert.match(app.text('portion-total'), /265 kcal/);
    app.field('weighing-state').value = '1';
    app.field('weighing-state').dispatchEvent(new app.document.defaultView.Event('change'));
    assert.equal(app.field('grams').value, '170');
    assert.match(app.text('portion-total'), /269 kcal/);
    app.submit('portion-form');
    assert.equal(app.data.entries.at(-1).name, 'Pâtes sans œufs · cuit · 170 g');
    assert.equal(app.data.entries.at(-1).kcal, 269);
    app.fill('food-search', 'huile olive');
    app.field('food-results').querySelector('button').click();
    app.field('portion-presets').querySelector('button').click();
    assert.equal(app.field('grams').value, '4.6');
    assert.match(app.text('portion-total'), /41 kcal/);
    app.submit('portion-form');
    assert.equal(app.data.entries.at(-1).kcal, 41);
});

test('trouve les nouveaux plats et boissons et calcule le riz complet dans les deux états', t => {
    const app = openApp(t);
    app.field('meals').querySelectorAll('button')[1].click();
    const category = name => app.field('food-categories').querySelector(`[data-group="${name}"]`);
    const result = name => [...app.field('food-results').querySelectorAll('button')].find(
        button => button.querySelector('span').firstChild.textContent === name);
    category('dishes').click();
    assert.match(result('Lasagnes à la viande').textContent, /154 kcal/);
    assert.ok(result('Pizza margherita'));
    result('Lasagnes à la viande').click();
    assert.equal(app.field('grams').value, '250');
    assert.match(app.text('portion-total'), /385 kcal/);
    app.submit('portion-form');
    assert.deepEqual(app.data.entries.at(-1), {
        id: 'added', date: today, meal: 'lunch', name: 'Lasagnes à la viande · 250 g', kcal: 385
    });
    app.click('reset-catalog');
    assert.match(app.text('recent-food-list'), /Lasagnes à la viande/);
    category('drinks').click();
    assert.match(result('Boisson à l’avoine').textContent, /47 kcal/);
    assert.ok(result('Jus d’orange'));
    app.fill('food-search', 'riz complet');
    result('Riz complet').click();
    assert.match(app.text('portion-total'), /160 kcal/);
    const weighing = app.field('weighing-state');
    weighing.value = '1';
    weighing.dispatchEvent(new app.document.defaultView.Event('change'));
    assert.equal(app.field('grams').value, '60');
    assert.match(app.text('portion-total'), /210 kcal/);
    assert.equal(app.data.entries.length, oldState.entries.length + 1);
});

test('importe les pesées, affiche la tendance et propose de reprendre le dernier poids', t => {
    const data = {...structuredClone(oldState), profile: {...oldState.profile, goalMode: 'maintain',
        weighIns: {[today]: 76.12}}};
    const app = openApp(t, {data, withings: true});
    app.click('settings-button');
    assert.equal(app.visible('import-withings'), true);
    app.click('import-withings');
    assert.match(app.text('withings-status'), /nouvelle pesée importée/);
    data.withingsAdded = 0;
    app.click('import-withings');
    assert.match(app.text('withings-status'), /Aucune nouvelle pesée Withings trouvée dans Health Connect/);
    app.click('edit-profile');
    assert.match(app.text('withings-latest'), /Dernière pesée importée de Withings · 76[.,]12 kg/);
    assert.match(app.text('observed-pace'), /−1 kg\/semaine/);
    assert.equal(app.field('weight').value, '78,5');
    app.click('use-withings-weight');
    assert.equal(app.field('weight').value, '76,12');
    app.submit('profile-form');
    assert.equal(app.data.profile.withingsId, 'latest');
    assert.equal(app.data.profile.weight, 76.12);
});

test('distingue le résultat de la lecture Withings de l’historique enregistré', t => {
    const data = {...structuredClone(oldState), withingsStatus: 'done', withingsAdded: 1, withingsWeights: {
        old: {id: 'old', time: Date.UTC(2026, 1, 1, 8), day: '2026-02-01', kg: 63.531}
    }};
    let notify;
    const app = openApp(t, {data, withings: true, readWithings: callback => { notify = callback; }});
    app.click('settings-button');
    app.click('withings-diagnostic');
    assert.equal(app.field('settings').open, false);
    assert.equal(app.field('withings-diagnostic-dialog').open, true);
    assert.match(app.text('withings-diagnostic-result'), /en cours/);
    assert.equal(app.field('withings-diagnostic-retry').disabled, true);
    const history = app.text('withings-diagnostic-history');
    assert.match(history, /1 pesée enregistrée.*01\.02\.2026/);

    data.withingsStatus = 'empty';
    notify();
    assert.match(app.text('withings-diagnostic-result'), /Aucune pesée Withings lisible/);
    assert.equal(app.text('withings-diagnostic-history'), history);

    app.click('withings-diagnostic-retry');
    data.withingsStatus = 'done';
    data.withingsAdded = 0;
    notify();
    assert.match(app.text('withings-diagnostic-result'), /a renvoyé des pesées.*Aucune nouvelle/);
    assert.equal(app.text('withings-diagnostic-history'), history);

    app.click('withings-diagnostic-retry');
    data.withingsAdded = 1;
    data.withingsWeights.latest = {id: 'latest', time: Date.UTC(2026, 10, 7, 8), day: today, kg: 65};
    notify();
    assert.match(app.text('withings-diagnostic-result'), /1 nouvelle pesée ajoutée/);
    assert.match(app.text('withings-diagnostic-history'), /2 pesées enregistrées.*07\.11\.2026/);
});

test('affiche les 243 pesées importées par date depuis le diagnostic et le profil', t => {
    const data = structuredClone(oldState);
    const days = Array.from({length: 243}, (_, index) => {
        const time = Date.UTC(2026, 1, 1 - index, 8);
        return {id: 'record-' + index, time, day: new Date(time).toISOString().slice(0, 10), kg: 65};
    });
    const unordered = [...days.slice(100), ...days.slice(0, 100).reverse()];
    data.withingsWeights = Object.fromEntries(unordered.map(record => [record.id, record]));
    const app = openApp(t, {data, withings: true, readWithings: () => {}});

    app.click('settings-button');
    app.click('withings-diagnostic');
    app.click('diagnostic-withings-history');
    assert.equal(app.field('withings-history').open, true);
    assert.match(app.text('withings-history-count'), /243 pesées enregistrées/);
    const visibleDays = () => Array.from(app.field('withings-weights').querySelectorAll('time'), item => item.dateTime);
    assert.deepEqual(visibleDays(), days.map(record => record.day));
    assert.match(app.field('withings-weights').firstElementChild.textContent, /01\.02\.2026.*65 kg/);

    assert.equal(app.back(), true);
    assert.equal(app.field('withings-history').open, false);
    assert.equal(app.field('withings-diagnostic-dialog').open, true);
    app.back();
    app.editProfile();
    app.click('profile-withings-history');
    assert.equal(app.field('withings-history').open, true);
    assert.deepEqual(visibleDays(), days.map(record => record.day));
});

test('ouvre le bon repas en un appui et ajoute sur le jour affiché', t => {
    const app = openApp(t);
    const meals = () => [...app.field('meals').querySelectorAll('button')];
    assert.equal(app.visible('quick-meal-title'), true);
    assert.deepEqual(meals().map(button => button.querySelector('.meal-label').firstChild.textContent),
        ['Petit-déjeuner', 'Midi', 'Soir']);
    assert.equal(meals()[1].querySelector('small').textContent, '195 kcal');

    app.click('previous');
    meals()[2].click();
    assert.equal(app.text('meal-title'), 'Soir');
    assert.equal(app.document.activeElement.id, 'meal-title');
    assert.equal(app.visible('food-search'), true);
    app.fill('food-search', 'chocolat');
    app.field('food-results').querySelector('button').click();
    app.fill('grams', '20');
    app.submit('portion-form');
    app.click('back');

    assert.equal(app.field('day').dateTime, '2026-11-06');
    assert.equal(meals()[2].querySelector('small').textContent, '107 kcal');
    assert.equal(app.document.activeElement, meals()[2]);
    assert.deepEqual(app.data, {...oldState, entries: [...oldState.entries, {
        id: 'added', date: '2026-11-06', meal: 'dinner', name: 'Chocolat noir · 20 g', kcal: 107
    }]});
    app.click('return-today');
    assert.equal(app.text('total'), '247 kcal');

    meals()[1].click();
    app.fill('food-search', 'riz');
    assert.equal(app.back(), true);
    assert.equal(app.visible('meal'), true);
    assert.equal(app.visible('food-categories'), true);
    assert.equal(app.back(), true);
    assert.equal(app.document.activeElement, meals()[1]);
    assert.equal(app.field('day').dateTime, today);
});

test('ouvre directement l’état de pesée recherché et garde les valeurs du journal', t => {
    const data = structuredClone(oldState);
    const before = structuredClone(data);
    const app = openApp(t, {data});
    app.field('meals').querySelectorAll('button')[1].click();
    app.fill('food-search', 'pates sans oeufs cuit');
    const cooked = app.field('food-results').querySelector('button');
    assert.match(cooked.textContent, /158 kcal \/ 100 g · cuit/);
    cooked.click();
    assert.equal(app.field('weighing-state').value, '1');
    assert.equal(app.field('grams').value, '170');
    assert.deepEqual(data, before);

    app.fill('grams', '150');
    app.submit('portion-form');
    assert.deepEqual(data, {...before, entries: [...before.entries, {
        id: 'added', date: today, meal: 'lunch', name: 'Pâtes sans œufs · cuit · 150 g', kcal: 237
    }]});

    app.fill('food-search', 'pâtes cuites');
    assert.equal(app.field('food-results').querySelectorAll('button').length, 2);
    app.fill('food-search', 'pâtes sèches assiette');
    assert.equal(app.visible('food-empty'), true);
    app.fill('food-search', 'boeuf hache cru');
    const raw = app.field('food-results').querySelector('button');
    assert.match(raw.textContent, /208 kcal \/ 100 g · cru/);
    raw.click();
    assert.equal(app.field('weighing-state').value, '1');
    assert.equal(app.field('grams').value, '125');
    app.field('portion-dialog').querySelector('.close').click();
    assert.equal(data.entries.length, before.entries.length + 1);
});

test('retrouve des aliments du catalogue par leur nom courant', t => {
    const app = openApp(t, {detailed: false});
    app.field('meals').querySelectorAll('button')[1].click();
    app.fill('food-search', '  POMME  ');
    const [first, ...others] = app.field('food-results').querySelectorAll('button');
    assert.equal(first.querySelector('span').firstChild.textContent, 'Pomme');
    assert.equal(first.querySelector('small').textContent, '52 kcal / 100 g');
    assert.ok(others.some(row => row.textContent.startsWith('Laitue pommée')));
    assert.ok(others.some(row => row.textContent.startsWith('Pommes de terre')));
    first.click();
    assert.equal(app.text('portion-title'), 'Pomme');
    assert.equal(app.field('grams').value, '150');
    assert.match(app.text('portion-total'), /78 kcal/);
    app.field('portion-dialog').querySelector('.close').click();

    for (const [query, name, kcal] of [
        ['patates cuites', 'Pommes de terre nouvelles', 66],
        ['filet de poulet', 'Blanc de poulet grillé', 128],
        ['œufs durs', 'Œuf dur', 156]
    ]) {
        app.fill('food-search', query);
        const rows = app.field('food-results').querySelectorAll('button');
        assert.equal(rows.length, query === 'patates cuites' ? 3 : 1, query);
        assert.ok(rows[0].textContent.includes(name), query);
        assert.ok(rows[0].textContent.includes(kcal + ' kcal / 100 g'), query);
    }
    for (const query of ['filet de poulet cru']) {
        app.fill('food-search', query);
        assert.equal(app.visible('food-empty'), true, query);
    }
    assert.deepEqual(app.data, oldState);
});

test('ouvre directement une date du journal et saisit dans le jour sélectionné', t => {
    const data = structuredClone(oldState);
    const past = '2026-10-25';
    const previousDay = '2026-10-24';
    data.entries.push({id: 'past', date: past, meal: 'lunch', name: 'Poire', kcal: 75});
    data.profile.targetWeight = 74;
    data.profile.weighIns = {[past]: 79.2, [today]: 78.5};
    const before = structuredClone(data);
    const app = openApp(t, {data, detailed: false});

    app.click('choose-day');
    assert.equal(app.field('day-dialog').open, true);
    assert.equal(app.field('day-input').value, today);
    assert.equal(app.document.activeElement.id, 'day-input');
    app.fill('day-input', past);
    assert.equal(app.back(), true);
    assert.equal(app.field('day-dialog').open, false);
    assert.equal(app.field('day').dateTime, today);

    app.click('choose-day');
    assert.equal(app.field('day-input').value, today);
    app.fill('day-input', '');
    app.submit('day-form');
    assert.equal(app.field('day-dialog').open, true);
    assert.equal(app.field('day').dateTime, today);
    app.fill('day-input', past);
    app.submit('day-form');
    assert.equal(app.field('day-dialog').open, false);
    assert.equal(app.field('day').dateTime, past);
    assert.equal(app.text('total'), '75 kcal');
    app.click('previous');
    assert.equal(app.field('day').dateTime, previousDay);
    app.click('next');
    assert.equal(app.field('day').dateTime, past);
    assert.deepEqual(data, before);

    app.field('meals').querySelectorAll('button')[1].click();
    assert.match(app.text('meal-entries'), /Poire/);
    app.fill('food-search', 'pomme');
    app.field('food-results').querySelector('button').click();
    assert.equal(app.field('portion-dialog').getAttribute('aria-describedby'), 'portion-destination');
    assert.match(app.text('portion-destination'), /^Midi · .*25 octobre 2026$/);
    assert.equal(app.back(), true);
    assert.deepEqual(data, before);

    app.click('manual-open');
    app.fill('food', 'Soupe');
    app.fill('kcal', '120');
    app.submit('entry-form');
    app.click('back');
    assert.equal(app.text('total'), '195 kcal');
    app.click('return-today');
    assert.equal(app.field('day').dateTime, today);
    assert.equal(app.text('total'), '247 kcal');
    assert.deepEqual(data, {...before, entries: [...before.entries,
        {id: 'added', date: past, meal: 'lunch', name: 'Soupe', kcal: 120}]});

    app.field('meals').querySelectorAll('button')[2].click();
    app.fill('food-search', 'pomme');
    app.field('food-results').querySelector('button').click();
    assert.match(app.text('portion-destination'), /^Soir · .*7 novembre 2026$/);
});

test('efface une recherche en un appui et revient à la catégorie sans ouvrir le clavier', t => {
    const data = structuredClone(oldState);
    data.profile.weighIns = {[today]: 78.5};
    data.withingsWeights = {old: {day: '2026-11-01', kg: 78}};
    const before = structuredClone(data);
    const app = openApp(t, {data});
    app.field('meals').querySelectorAll('button')[1].click();

    const search = app.field('food-search');
    const category = app.field('food-categories').querySelector('[data-group="starches"]');
    assert.equal(app.visible('clear-food-search'), false);
    category.click();
    assert.equal(app.visible('reset-catalog'), true);
    app.click('reset-catalog');
    assert.equal(app.document.activeElement, category);
    assert.equal(app.visible('food-categories'), true);
    category.click();
    assert.equal(app.back(), true);
    assert.equal(app.document.activeElement, category);

    app.fill('food-search', 'sans correspondance');
    assert.equal(app.visible('food-empty'), true);
    assert.equal(app.visible('reset-catalog'), false);
    assert.equal(app.visible('clear-food-search'), true);
    app.click('clear-food-search');
    assert.equal(search.value, '');
    assert.equal(app.document.activeElement, search);
    assert.equal(app.visible('food-categories'), true);
    assert.equal(app.visible('clear-food-search'), false);

    app.fill('food-search', 'pomme');
    assert.match(app.text('food-results'), /Pomme/);
    app.fill('food-search', '…');
    assert.equal(app.visible('clear-food-search'), true);
    assert.equal(app.back(), true);
    assert.equal(app.visible('meal'), true);
    assert.equal(search.value, '');
    assert.equal(app.document.activeElement, app.field('catalog-title'));
    assert.deepEqual(data, before);
});

test('reprend une recherche sans résultat en saisie manuelle et préserve le brouillon', t => {
    const app = openApp(t, {detailed: false});
    app.click('previous');
    app.field('meals').querySelectorAll('button')[2].click();

    app.fill('food-search', 'pomme');
    app.click('manual-open');
    assert.equal(app.field('food').value, '');
    assert.equal(app.document.activeElement, app.field('food'));
    app.click('manual-open');

    app.fill('food-search', '  Galette maison  ');
    app.click('manual-open');
    assert.equal(app.field('food').value, 'Galette maison');
    assert.equal(app.document.activeElement, app.field('kcal'));
    assert.deepEqual(app.data, oldState);

    app.fill('kcal', '230');
    app.click('manual-open');
    app.fill('food-search', 'Soupe maison');
    app.click('manual-open');
    assert.equal(app.field('food').value, 'Galette maison');
    assert.equal(app.field('kcal').value, '230');
    app.submit('entry-form');
    assert.deepEqual(app.data, {...oldState, entries: [...oldState.entries, {
        id: 'added', date: '2026-11-06', meal: 'dinner', name: 'Galette maison', kcal: 230
    }]});

    app.click('manual-open');
    app.fill('food-search', 'a'.repeat(81));
    app.click('manual-open');
    assert.equal(app.field('food').value, '');
    assert.equal(app.document.activeElement, app.field('food'));
});

test('le retour Android replie la saisie manuelle avant de quitter la recherche ou le repas', t => {
    const data = structuredClone(oldState);
    data.profile.weighIns = {[today]: 78.5};
    data.withingsWeights = {old: {day: '2026-11-01', kg: 78}};
    const before = structuredClone(data);
    const app = openApp(t, {data, detailed: false});
    app.click('previous');
    app.field('meals').querySelectorAll('button')[2].click();
    const manual = app.field('manual-open');
    const search = app.field('food-search');

    app.click('manual-open');
    app.fill('food', 'Galette maison');
    app.fill('kcal', '230');
    assert.equal(app.back(), true);
    assert.equal(app.visible('meal'), true);
    assert.equal(app.visible('entry-form'), false);
    assert.equal(manual.getAttribute('aria-expanded'), 'false');
    assert.equal(app.document.activeElement, manual);
    assert.deepEqual(data, before);

    app.fill('food-search', 'Soupe maison');
    app.click('manual-open');
    assert.equal(app.field('food').value, 'Galette maison');
    assert.equal(app.field('kcal').value, '230');
    assert.equal(app.back(), true);
    assert.equal(app.visible('entry-form'), false);
    assert.equal(app.visible('catalog-results'), true);
    assert.equal(search.value, 'Soupe maison');

    assert.equal(app.back(), true);
    assert.equal(app.visible('food-categories'), true);
    assert.equal(search.value, '');
    app.click('manual-open');
    assert.equal(app.field('food').value, 'Galette maison');
    assert.equal(app.field('kcal').value, '230');
    assert.deepEqual(data, before);
    app.submit('entry-form');
    assert.deepEqual(data, {...before, entries: [...before.entries, {
        id: 'added', date: '2026-11-06', meal: 'dinner', name: 'Galette maison', kcal: 230
    }]});
});

test('accepte une virgule dans la quantité et bloque les portions invalides', t => {
    const app = openApp(t, {detailed: false});
    app.field('meals').querySelectorAll('button')[1].click();
    app.fill('food-search', 'huile olive');
    app.field('food-results').querySelector('button').click();
    assert.equal(app.field('grams').inputMode, 'decimal');
    const before = structuredClone(app.data);
    app.fill('grams', '4,6');
    assert.match(app.text('portion-total'), /41 kcal/);
    for (const invalid of ['', '0,9', '2000,1', '4,65', '4,', '4,6 kg', '4,6 ml', '2e2', '2000']) {
        app.fill('grams', invalid);
        assert.equal(app.field('add-portion').disabled, true, invalid);
        app.submit('portion-form');
    }
    assert.deepEqual(app.data, before);
    app.fill('grams', '4,6 g');
    assert.equal(app.field('add-portion').disabled, false);
    assert.equal(app.visible('portion-error'), false);
    assert.match(app.text('portion-total'), /41 kcal/);
    assert.equal(app.field('portion-presets').querySelector('button').getAttribute('aria-pressed'), 'true');
    app.submit('portion-form');
    assert.deepEqual(app.data, {...before, entries: [...before.entries,
        {id: 'added', date: today, meal: 'lunch', name: 'Huile d’olive · 4,6 g', kcal: 41}
    ]});
    const reopened = openApp(t, {data: app.data, detailed: false});
    reopened.field('meals').querySelectorAll('button')[2].click();
    reopened.field('recent-food-list').querySelector('button').click();
    assert.equal(reopened.field('grams').value, '4.6');
    assert.match(reopened.text('portion-total'), /41 kcal/);
    reopened.back();
    reopened.fill('food-search', 'banane');
    reopened.field('food-results').querySelector('button').click();
    for (const amount of ["1'250,5 g", '1’250,5 g', '1 250,5 g', '1\u00a0250,5 g', '1\u202f250,5 g']) {
        reopened.fill('grams', amount);
        assert.equal(reopened.field('add-portion').disabled, false, amount);
        assert.match(reopened.text('portion-total'), /1\s125 kcal/);
    }
    for (const amount of ['1,250 g', '1 25 g', '2’000,1 g']) {
        reopened.fill('grams', amount);
        assert.equal(reopened.field('add-portion').disabled, true, amount);
    }
});

test('consulte et corrige les aliments du repas sans descendre sous le catalogue', t => {
    const data = structuredClone(oldState);
    data.entries.push({id: 'yesterday', date: '2026-11-06', meal: 'lunch', name: 'Soupe', kcal: 130});
    const before = structuredClone(data);
    const app = openApp(t, {data, detailed: false});
    const openLunch = () => app.field('meals').querySelectorAll('button')[1].click();
    openLunch();

    const saved = app.field('meal-saved');
    const summary = app.field('meal-saved-title');
    assert.equal(saved.open, false);
    assert.equal(saved.nextElementSibling.className, 'catalog');
    assert.equal(summary.textContent, '1 aliment enregistré · 195 kcal');
    summary.click();
    assert.equal(saved.open, true);
    assert.match(app.text('meal-entries'), /Riz cuit/);
    assert.doesNotMatch(app.text('meal-entries'), /Soupe|Pomme/);
    assert.deepEqual(data, before);

    app.click('manual-open');
    app.fill('food', 'Riz cuit (150 g)');
    app.fill('kcal', '80');
    app.submit('entry-form');
    assert.equal(saved.open, true);
    assert.equal(summary.textContent, '2 aliments enregistrés · 275 kcal');
    const remove = app.field('meal-entries').querySelectorAll('button');
    assert.match(remove[0].getAttribute('aria-label'), /80 kcal/);
    assert.match(remove[1].getAttribute('aria-label'), /195 kcal/);
    remove[0].click();
    assert.equal(app.text('delete-name'), 'Riz cuit (150 g)');
    assert.match(app.text('delete-context'), /^80 kcal · Midi · .*7 novembre 2026$/);
    assert.equal(app.field('delete-dialog').getAttribute('aria-describedby'), 'delete-name delete-context');
    assert.equal(app.back(), true);
    assert.equal(summary.textContent, '2 aliments enregistrés · 275 kcal');
    remove[0].click();
    app.click('delete-confirm');
    assert.equal(app.document.activeElement, summary);
    assert.equal(summary.textContent, '1 aliment enregistré · 195 kcal');
    assert.deepEqual(data, before);

    app.click('back');
    app.click('previous');
    openLunch();
    assert.equal(saved.open, false);
    assert.equal(summary.textContent, '1 aliment enregistré · 130 kcal');
    summary.click();
    app.field('meal-entries').querySelector('button').click();
    assert.match(app.text('delete-context'), /^130 kcal · Midi · .*6 novembre 2026$/);
    app.click('delete-confirm');
    assert.equal(saved.hidden, true);
    assert.equal(saved.open, false);
    assert.equal(app.document.activeElement, app.field('meal-title'));
    assert.deepEqual(data, {...before, entries: before.entries.filter(entry => entry.id !== 'yesterday')});

    app.click('back');
    app.click('return-today');
    app.field('legacy-entries').querySelector('button').click();
    assert.match(app.text('delete-context'), /^52 kcal · samedi,? 7 novembre 2026$/);
});

test('reprend les aliments récents du repas avant ceux des autres repas', t => {
    const data = structuredClone(oldState);
    data.entries.push(
        {id: 'apple', date: today, meal: 'breakfast', name: 'Pomme · 150 g', kcal: 78},
        {id: 'pasta-breakfast', date: '2026-11-05', meal: 'breakfast', name: 'Pâtes sans œufs · sec · 50 g', kcal: 177},
        {id: 'pasta-dry', date: today, meal: 'lunch', name: 'Pâtes sans œufs · sec · 75 g', kcal: 265},
        {id: 'yogourt', date: today, meal: 'breakfast', name: 'Yogourt nature · 125 g', kcal: 83},
        {id: 'chocolate', date: today, meal: 'dinner', name: 'Chocolat noir · 20 g', kcal: 107},
        {id: 'pasta-cooked', date: '2026-11-06', meal: 'lunch', name: 'Pâtes sans œufs · cuit · 170,5 g', kcal: 269},
        {id: 'manual', date: today, meal: 'lunch', name: 'Pâtes sans œufs · sec · 80 g', kcal: 400}
    );
    const before = structuredClone(data);
    const app = openApp(t, {data, detailed: false});
    const recent = () => [...app.field('recent-food-list').querySelectorAll('button')];
    const names = () => recent().map(button => button.querySelector('span').firstChild.textContent);
    app.field('meals').querySelectorAll('button')[0].click();
    assert.deepEqual(names(), ['Yogourt nature', 'Pâtes sans œufs · sec', 'Pomme']);
    recent()[1].click();
    assert.equal(app.field('weighing-state').value, '0');
    assert.equal(app.field('grams').value, '50');
    app.field('portion-dialog').querySelector('.close').click();
    app.click('back');
    app.field('meals').querySelectorAll('button')[2].click();
    assert.equal(app.visible('recent-foods'), true);
    assert.deepEqual(names(), ['Chocolat noir', 'Pâtes sans œufs · cuit', 'Yogourt nature']);

    app.fill('food-search', 'pomme');
    assert.equal(app.visible('recent-foods'), false);
    assert.match(app.text('food-results'), /Pomme/);
    app.click('clear-food-search');
    recent()[1].click();
    assert.equal(app.field('weighing-state').value, '1');
    assert.equal(app.field('grams').value, '170.5');
    assert.match(app.text('portion-total'), /269 kcal/);
    app.field('portion-dialog').querySelector('.close').click();
    assert.deepEqual(data, before);

    recent()[1].click();
    app.fill('grams', '150');
    app.submit('portion-form');
    assert.deepEqual(data, {...before, entries: [...before.entries,
        {id: 'added', date: today, meal: 'dinner', name: 'Pâtes sans œufs · cuit · 150 g', kcal: 237}]});
    assert.equal(recent()[0].querySelector('small').textContent, '150 g');
    app.field('meal-entries').querySelector('button').click();
    app.click('delete-confirm');
    assert.deepEqual(data, before);
    assert.equal(recent()[1].querySelector('small').textContent, '170,5 g');
});

test('affiche et annonce le nombre de fiches trouvées sans écrire dans le journal', t => {
    const data = structuredClone(oldState);
    data.profile.weighIns = {[today]: 78.5};
    data.withingsWeights = {old: {day: '2026-11-01', kg: 78}};
    const before = structuredClone(data);
    const app = openApp(t, {data});
    app.field('meals').querySelectorAll('button')[1].click();

    const count = app.field('search-count');
    const results = app.field('food-results');
    assert.equal(count.getAttribute('role'), 'status');
    assert.equal(app.visible('search-count'), true);
    assert.equal(count.textContent, '');

    app.fill('food-search', 'pomme');
    assert.ok(results.childElementCount > 1);
    assert.equal(count.textContent, results.childElementCount + ' résultats');
    const announcement = count.firstChild;
    app.fill('food-search', 'POMME');
    assert.equal(count.firstChild, announcement);

    app.fill('food-search', 'pâtes sans œufs');
    assert.equal(results.childElementCount, 1);
    assert.equal(count.textContent, '1 résultat');
    results.firstElementChild.click();
    assert.equal(app.field('portion-dialog').open, true);
    app.back();
    assert.equal(count.textContent, '1 résultat');

    app.fill('food-search', 'sans correspondance');
    assert.equal(count.textContent, '0 résultat');
    assert.equal(app.visible('food-empty'), true);
    assert.equal(app.visible('manual-open'), true);

    app.back();
    assert.equal(count.textContent, '');
    assert.equal(app.visible('food-categories'), true);
    app.field('food-categories').querySelector('[data-group="starches"]').click();
    assert.equal(count.textContent, '');
    assert.deepEqual(data, before);
});

test('la portion place le focus sur le nom puis le rend à la fiche après annulation', t => {
    const data = structuredClone(oldState);
    data.entries.push({id: 'pasta', date: today, meal: 'lunch',
        name: 'Pâtes sans œufs · cuit · 170,5 g', kcal: 269});
    const before = structuredClone(data);
    const app = openApp(t, {data});
    app.field('meals').querySelector('button').click();
    const recent = app.field('recent-food-list').querySelector('button');
    app.field('food-search').focus();
    recent.click();
    assert.equal(app.document.activeElement, app.field('portion-title'));
    assert.match(app.text('portion-title'), /Pâtes/);
    assert.equal(app.field('portion-presets').getAttribute('role'), 'group');
    assert.equal(app.back(), true);
    assert.equal(app.document.activeElement, recent);

    app.fill('food-search', 'pomme');
    const result = app.field('food-results').querySelector('button');
    app.field('food-search').focus();
    result.click();
    assert.equal(app.document.activeElement, app.field('portion-title'));
    assert.equal(app.text('portion-title'), result.querySelector('span').firstChild.textContent);
    app.field('portion-dialog').querySelector('.close').click();
    assert.equal(app.document.activeElement, result);
    assert.equal(app.field('food-search').value, 'pomme');
    assert.deepEqual(data, before);
});

test('une longue liste d’aliments défile avec la page', t => {
    const app = openApp(t);
    app.field('meals').querySelector('button').click();
    app.field('food-categories').querySelector('[data-group="vegetables"]').click();
    const results = app.field('food-results');
    const assertPageScroll = () => {
        assert.ok(results.querySelectorAll('button').length > 10);
        const {overflow, overflowY, maxHeight} = app.document.defaultView.getComputedStyle(results);
        assert.doesNotMatch(overflow + ' ' + overflowY, /\b(auto|scroll)\b/);
        assert.ok(!maxHeight || maxHeight === 'none');
    };
    assertPageScroll();
    app.fill('food-search', 'cuit');
    assertPageScroll();
});

test('confirme un ajout du catalogue dans la fenêtre visible sans déplacer le focus', t => {
    const app = openApp(t);
    const window = app.document.defaultView;
    const feedback = app.field('catalog-feedback');
    const saveEntry = window.NutritionHost.addEntry;
    const timers = new Map();
    let nextTimer = 0;
    window.setTimeout = (callback, delay) => {
        assert.equal(delay, 5000);
        const id = ++nextTimer;
        timers.set(id, callback);
        return id;
    };
    window.clearTimeout = id => timers.delete(id);

    app.field('meals').querySelectorAll('button')[1].click();
    app.fill('food-search', 'pomme');
    const result = app.field('food-results').querySelector('button');
    result.focus();
    assert.equal(feedback.getAttribute('role'), 'status');
    assert.equal(feedback.hidden, false);
    assert.equal(window.getComputedStyle(feedback).position, 'fixed');
    assert.equal(window.getComputedStyle(feedback).pointerEvents, 'none');

    result.click();
    assert.equal(app.back(), true);
    assert.equal(app.data.entries.length, oldState.entries.length);
    assert.equal(feedback.textContent, '');

    result.click();
    window.NutritionHost.addEntry = () => false;
    app.submit('portion-form');
    assert.equal(app.field('portion-dialog').open, true);
    assert.match(app.text('portion-error'), /n’a pas été enregistré/);
    assert.equal(timers.size, 0);
    assert.equal(feedback.textContent, '');

    window.NutritionHost.addEntry = saveEntry;
    const focusBeforeSave = app.document.activeElement;
    app.submit('portion-form');
    assert.equal(app.field('portion-dialog').open, false);
    assert.ok([focusBeforeSave, result].includes(app.document.activeElement));
    assert.equal(app.field('food-search').value, 'pomme');
    assert.equal(app.data.entries.length, oldState.entries.length + 1);
    assert.deepEqual(app.data.entries.slice(0, -1), oldState.entries);
    assert.deepEqual(app.data.profile, oldState.profile);
    assert.equal(app.data.goal, oldState.goal);
    assert.equal(feedback.textContent, app.data.entries.at(-1).name + ' ajouté au repas.');
    assert.equal(timers.size, 1);

    result.click();
    assert.equal(feedback.textContent, '');
    assert.equal(timers.size, 0);
    app.submit('portion-form');
    const expire = timers.get(nextTimer);
    timers.delete(nextTimer);
    expire();
    assert.equal(feedback.textContent, '');

    result.click();
    app.submit('portion-form');
    app.click('back');
    assert.equal(feedback.textContent, '');
    assert.equal(timers.size, 0);
});

test('confirme une saisie manuelle seulement après son enregistrement', t => {
    const app = openApp(t);
    const host = app.document.defaultView.NutritionHost;
    const addEntry = host.addEntry;
    app.click('previous');
    const date = app.field('day').dateTime;
    app.field('meals').querySelectorAll('button')[2].click();
    app.click('manual-open');
    app.fill('food', '  Soupe maison  ');
    app.fill('kcal', '180');

    host.addEntry = () => false;
    app.submit('entry-form');
    assert.equal(app.text('catalog-feedback'), '');
    assert.equal(app.field('food').value, '  Soupe maison  ');
    assert.equal(app.field('kcal').value, '180');
    assert.equal(app.data.entries.length, oldState.entries.length);
    assert.equal(app.visible('entry-error'), true);

    host.addEntry = (day, meal, name, kcal) => addEntry(day, meal, name.trim(), kcal);
    app.submit('entry-form');
    assert.equal(app.text('catalog-feedback'), 'Ajouté au repas · Soupe maison · 180 kcal');
    assert.equal(app.visible('entry-error'), false);
    assert.equal(app.field('food').value, '');
    assert.equal(app.field('kcal').value, '');
    assert.deepEqual(app.data, {
        ...oldState,
        entries: [...oldState.entries, {id: 'added', date, meal: 'dinner', name: 'Soupe maison', kcal: 180}]
    });
    assert.match(app.text('meal-entries'), /Soupe maison/);
});

test('ouvre la galerie native, gère le retour et conserve le journal', t => {
    const requests = [];
    const app = openApp(t, {pickMealPhoto: id => requests.push(id)});
    app.document.querySelector('[data-meal="lunch"]').click();
    assert.equal(app.visible('meal-gallery-card'), true);
    app.click('meal-gallery');
    app.click('meal-gallery');
    assert.deepEqual(requests, [1]);
    assert.equal(app.field('meal-gallery').disabled, true);
    app.photo({request: 12, status: 'ready', photo: 'data:image/jpeg;base64,abcd'});
    assert.equal(app.visible('meal-photo-preview'), false);
    app.photo({request: 1, status: 'ready', photo: 'data:image/jpeg;base64,abcd'});
    assert.equal(app.visible('meal-photo-preview'), true);
    assert.equal(app.field('meal-photo-preview').getAttribute('src'), 'data:image/jpeg;base64,abcd');
    app.click('meal-gallery');
    app.photo({request: 2, status: 'cancelled'});
    assert.equal(app.visible('meal-photo-preview'), true);
    assert.equal(app.field('meal-gallery').disabled, false);
    app.click('clear-meal-photo');
    assert.equal(app.visible('meal-photo-preview'), false);
    assert.equal(app.data.entries.length, 2);
});

test('n’affiche pas la galerie sur un ancien pont Android', t => {
    const app = openApp(t);
    app.document.querySelector('[data-meal="lunch"]').click();
    assert.equal(app.visible('meal-gallery-card'), false);
});

test('le réglage de clé ouvre une boîte native et affiche seulement le statut', t => {
    let opened = 0, configured = false;
    const app = openApp(t, {apiKey: {open: () => { opened++; }, has: () => configured}});
    app.click('settings-button');
    assert.equal(app.visible('api-key-settings'), true);
    assert.equal(app.text('api-key-label'), 'Clé API OpenAI');
    app.click('api-key-settings');
    assert.equal(opened, 1);
    configured = true;
    app.notifyApiKey();
    assert.equal(app.text('api-key-label'), 'Clé API OpenAI · enregistrée');
});

test('le réglage de clé reste caché sur l’ancienne version Android', t => {
    const app = openApp(t);
    app.click('settings-button');
    assert.equal(app.visible('api-key-settings'), false);
});

test('lit les pas avec autorisation explicite et sépare les deux sources', t => {
    const calls = [];
    const app = openApp(t, {readSteps: (day, interactive, reply) => {
        calls.push({day, interactive});
        reply(interactive ? {status: 'done', fit: 5432, nolatr: null} : {status: 'denied'});
    }});
    assert.deepEqual(calls, [{day: today, interactive: false}]);
    assert.match(app.text('steps-status'), /Autorise la lecture/);
    app.click('steps-refresh');
    assert.deepEqual(calls.at(-1), {day: today, interactive: true});
    assert.match(app.text('fit-steps'), /^5\s432 pas$/);
    assert.equal(app.text('nolatr-steps'), 'Aucun pas transmis');
    assert.equal(app.text('total'), '247 kcal');
});

test('masque le résultat périmé en changeant de jour et distingue zéro des données absentes', t => {
    const replies = [];
    const app = openApp(t, {readSteps: (day, interactive, reply) => replies.push({day, interactive, reply})});
    app.click('previous');
    assert.equal(replies[1].day, '2026-11-06');
    replies[0].reply({status: 'done', fit: 123, nolatr: 456});
    assert.equal(app.visible('steps-counts'), false);
    replies[1].reply({status: 'done', fit: 0, nolatr: 1234});
    assert.equal(app.text('fit-steps'), '0 pas');
    assert.match(app.text('nolatr-steps'), /^1\s234 pas$/);
});

test('met la photo en tête et permet d’ajouter, modifier et supprimer', t => {
    const rows = [];
    let request;
    const app = openApp(t, {capture: {
        captureMealPhoto: id => { request = id; },
        pickMealPhoto: id => { request = id; },
        photoMealsForDay: day => JSON.stringify(rows.filter(row => row.date === day)),
        savePhotoMeal: (id, date, time, note, photo) => {
            const row = {id: id || 'photo-1', date, time, note, photo};
            if (id) rows[rows.findIndex(r => r.id === id)] = row; else rows.push(row);
            return true;
        },
        deletePhotoMeal: id => rows.splice(rows.findIndex(r => r.id === id), 1).length === 1
    }});
    assert.ok(app.field('capture-card').nextElementSibling.nextElementSibling.matches('.summary'));
    assert.equal(app.visible('capture-card'), true);
    assert.equal(app.field('draft-add').disabled, true);
    app.click('draft-camera');
    app.photo({request, status:'ready', photo:'data:image/jpeg;base64,abcd'});
    assert.equal(app.visible('draft-image'), true);
    app.submit('draft-form');
    assert.equal(rows[0].date, today);
    assert.equal(rows[0].note, '');
    assert.equal(app.text('total'), '247 kcal');
    app.field('photo-log').querySelector('button').click();
    app.fill('draft-note', 'Poulet curry');
    app.submit('draft-form');
    assert.equal(rows[0].note, 'Poulet curry');
    assert.equal(rows[0].photo, 'data:image/jpeg;base64,abcd');
    app.field('photo-log').querySelector('button').click();
    app.click('draft-delete');
    assert.equal(rows.length, 0);
    assert.equal(app.visible('photo-log-section'), false);
    assert.equal(app.data.entries.length, 2);
});

test('personal API sends only the current draft on demand and shows a preview without changing calories', t => {
    const sent = [];
    const capture = {
        captureMealPhoto() {}, pickMealPhoto() {}, photoMealsForDay: () => '[]',
        savePhotoMeal: () => true, deletePhotoMeal: () => true,
        supportsMealAnalysis: () => true, analyzeMeal: (...args) => sent.push(args)
    };
    const {document, field} = openApp(t, {capture});
    const win = document.defaultView;
    const note = field('draft-note');
    const add = field('draft-analyze');
    assert.equal(field('draft-analysis').hidden, false);
    assert.equal(add.disabled, true);
    note.value = 'Poulet curry';
    note.dispatchEvent(new win.Event('input'));
    assert.equal(sent.length, 0);
    add.click();
    add.click();
    assert.deepEqual(sent, [[1, 'Poulet curry', '']]);
    win.dispatchEvent(new win.CustomEvent('nutrition-analysis', {detail: {
        request: 1, status: 'ok', result: {aliments: [
            {aliment: 'Poulet curry', grammes: 190, kcal: 340}
        ], note: 'Portion estimée.'}
    }}));
    assert.match(field('draft-analysis-result').textContent, /Poulet curry.*340 kcal/);
    assert.doesNotMatch(field('total').textContent, /340/);
    add.click();
    note.value = 'Riz';
    note.dispatchEvent(new win.Event('input'));
    win.dispatchEvent(new win.CustomEvent('nutrition-analysis', {detail: {request: 2, status: 'quota'}}));
    assert.match(field('draft-analysis-result').textContent, /Poulet curry/);
    assert.match(field('draft-analysis-status').textContent, /Texte modifié/);
    add.click();
    win.dispatchEvent(new win.CustomEvent('nutrition-analysis', {detail: {request: 3, status: 'quota'}}));
    assert.match(field('draft-analysis-status').textContent, /Limite OpenAI/);
});

test('analyse le texte libre une fois, classe les lignes et enregistre les corrections sans nouvel appel', t => {
    const sent = [], rows = [];
    const capture = {
        captureMealPhoto() {}, pickMealPhoto() {},
        photoMealsForDay: day => JSON.stringify(rows.filter(row => row.date === day)),
        savePhotoMeal: () => false,
        deletePhotoMeal: id => {
            const i = rows.findIndex(row => row.id === id);
            if (i < 0) return false;
            rows.splice(i, 1); return true;
        },
        saveAnalyzedMeal: (id, date, time, note, photo, json) => {
            const row = {id: id || 'one', date, time, note, photo, nutrition: JSON.parse(json)};
            if (id) rows[rows.findIndex(previous => previous.id === id)] = row;
            else rows.push(row);
            return true;
        },
        supportsMealAnalysis: () => true, hasApiKey: () => true, analyzeMeal: (...args) => sent.push(args)
    };
    const app = openApp(t, {capture});
    const win = app.document.defaultView;
    let timer;
    const regularSetTimeout = win.setTimeout.bind(win);
    const regularClearTimeout = win.clearTimeout.bind(win);
    win.setTimeout = (cb, delay, ...args) => {
        if (delay === 3000) { timer = cb; return 12345; }
        return regularSetTimeout(cb, delay, ...args);
    };
    win.clearTimeout = id => { if (id === 12345) timer = null; else regularClearTimeout(id); };
    const answer = (request, result) => win.dispatchEvent(new win.CustomEvent('nutrition-analysis',
        {detail: {request, status:'ok', result}}));
    app.fill('draft-note', 'Poulet');
    app.fill('draft-note', 'Poulet et riz');
    assert.equal(sent.length, 0);
    assert.ok(timer);
    timer();
    assert.equal(sent.length,1);
    assert.match(sent[0][1],/^Poulet et riz\nPour chaque aliment/);
    assert.equal(sent[0][2],'');
    answer(1, {note:'Portions indicatives', aliments: [
        {aliment:'Poulet', categorie:'proteines', grammes:125, kcal:200, proteines:33, glucides:0, lipides:6, fibres:0},
        {aliment:'Riz', categorie:'feculents', grammes:100, kcal:130, proteines:3, glucides:28, lipides:.4, fibres:null}
    ]});
    assert.match(app.text('draft-analysis-result'), /Féculents et céréales/);
    assert.match(app.text('draft-analysis-result'), /Fibres : ≥ 0 g/);
    const button = name => app.document.querySelector('[aria-label="' + name + '"]');
    button('Modifier Riz').click();
    app.fill('food-value-grammes', '50');
    assert.equal(app.field('food-value-kcal').value, '65');
    assert.equal(app.field('food-value-glucides').value, '14');
    assert.equal(app.field('food-value-fibres').value, '');
    app.submit('food-edit-form');
    assert.equal(sent.length, 1);
    assert.match(app.text('total'), /247 kcal/);
    app.submit('draft-form');
    assert.match(app.text('total'), /512 kcal/);
    assert.match(app.text('daily-macros'), /Glucides : ≈ 14 g/);
    button('Modifier Poulet et riz').click();
    button('Modifier Riz').click();
    app.fill('food-edit-name', 'Pâtes');
    assert.equal(app.field('food-value-kcal').value, '');
    app.fill('food-value-kcal', '75');
    app.submit('food-edit-form');
    app.submit('draft-form');
    assert.equal(rows.length, 1, 'an edit replaces the original meal');
    assert.match(app.text('total'), /522 kcal/);
    button('Modifier Poulet et riz').click();
    app.click('draft-delete');
    assert.match(app.text('total'), /247 kcal/);
    assert.equal(sent.length, 1);
});

test('une photo lance automatiquement une analyse et le bouton reste disponible pour relancer', t => {
    const sent = [];
    let picker;
    const app = openApp(t, {capture: {
        captureMealPhoto: n => { picker = n; }, pickMealPhoto() {},
        photoMealsForDay: () => '[]', savePhotoMeal: () => true, saveAnalyzedMeal: () => true,
        deletePhotoMeal: () => true, supportsMealAnalysis: () => true, hasApiKey: () => true,
        analyzeMeal: (...args) => sent.push(args)
    }});
    let timer;
    const win = app.document.defaultView;
    const previous = win.setTimeout.bind(win), clear = win.clearTimeout.bind(win);
    win.setTimeout = (fn, delay, ...args) => delay === 3000 ? (timer = fn, 12345) : previous(fn, delay, ...args);
    win.clearTimeout = id => { if (id === 12345) timer = null; else clear(id); };
    app.click('draft-camera');
    app.photo({request:picker, status:'ready', photo:'data:image/jpeg;base64,YWJj'});
    assert.ok(timer);
    timer();
    assert.equal(sent.length, 1);
    assert.equal(sent[0][0], 1);
    assert.match(sent[0][1], /une personne, non le volume du plat partagé/);
    assert.match(sent[0][1], /portion individuelle habituelle/);
    assert.equal(sent[0][2], 'data:image/jpeg;base64,YWJj');
    win.dispatchEvent(new win.CustomEvent('nutrition-analysis', {detail:{request:1,status:'quota'}}));
    assert.equal(timer, null);
    app.click('draft-analyze');
    assert.equal(sent.length, 2);
});

test('la sauvegarde du profil et la restauration ouvrent seulement le sélecteur demandé', t => {
    const requested = [];
    const app = openApp(t, {capture: {profileBackup: restore => requested.push(restore)}});
    app.click('settings-button');
    assert.equal(app.visible('export-profile'), true);
    assert.equal(app.visible('restore-profile'), true);
    app.click('export-profile');
    app.click('restore-profile');
    assert.deepEqual(requested, [false, true]);
});

test('suggère des aliments du catalogue sans imposer de choix ni appeler OpenAI', t => {
    const called = [];
    const app = openApp(t, {capture: {
        captureMealPhoto() {}, pickMealPhoto() {}, photoMealsForDay: () => '[]',
        savePhotoMeal: () => true, saveAnalyzedMeal: () => true, deletePhotoMeal: () => true,
        supportsMealAnalysis: () => true, analyzeMeal: (...args) => called.push(args)
    }});
    const list = app.field('food-edit-suggestions');
    const input = app.field('food-edit-name');
    app.click('draft-add-food');
    app.fill('food-edit-name', 'c');
    assert.equal(list.hidden, true);
    app.fill('food-edit-name', 'crev');
    assert.equal(input.getAttribute('aria-expanded'), 'true');
    assert.equal(list.children[0].textContent, 'Crevettes cuites');
    const win = app.document.defaultView;
    const key = value => input.dispatchEvent(new win.KeyboardEvent('keydown', {key:value, bubbles:true, cancelable:true}));
    key('ArrowDown');
    assert.equal(input.getAttribute('aria-activedescendant'), list.children[0].id);
    key('Enter');
    assert.equal(input.value, 'Crevettes cuites');
    assert.equal(list.hidden, true);
    assert.equal(app.field('food-value-grammes').value, '75');
    assert.equal(app.field('food-value-kcal').value, '64.5');
    app.fill('food-value-grammes', '50');
    assert.equal(app.field('food-value-kcal').value, '43');
    assert.notEqual(app.field('food-value-proteines').value, '');
    app.fill('food-edit-name', 'Plat libre maison');
    assert.equal(app.field('food-value-kcal').value, '');
    assert.equal(list.hidden, true);
    app.submit('food-edit-form');
    assert.match(app.text('draft-analysis-result'), /Plat libre maison/);
    assert.equal(called.length, 0);
});

test('crayon sans clavier forcé : nom, poids et valeurs derrière Détails nutritionnels', t => {
    const app = openApp(t, {capture: {
        captureMealPhoto() {}, pickMealPhoto() {}, photoMealsForDay: () => '[]',
        savePhotoMeal: () => true, saveAnalyzedMeal: () => true, deletePhotoMeal: () => true,
        supportsMealAnalysis: () => true, analyzeMeal() { assert.fail('appel inattendu'); }
    }});
    app.click('draft-add-food');
    assert.equal(app.document.activeElement.id, 'food-edit-title');
    assert.equal(app.field('food-edit-details').open, false);
    assert.equal(app.field('food-value-grammes').closest('details'), null);
    assert.equal(app.field('food-value-proteines').closest('details').id, 'food-edit-details');
    app.fill('food-edit-name', 'pain graham');
    const list = app.field('food-edit-suggestions');
    assert.equal(list.children[0].textContent, 'Pain complet');
    list.children[0].click();
    app.fill('food-value-grammes', '50');
    assert.equal(app.field('food-value-kcal').value, '106.5');
    app.submit('food-edit-form');
    assert.match(app.text('draft-analysis-result'), /Pain complet/);
    app.document.querySelector('[aria-label="Modifier Pain complet"]').click();
    assert.equal(app.field('food-value-kcal').value, '106.5');
    app.fill('food-value-grammes', '100');
    assert.equal(app.field('food-value-kcal').value, '213');
    app.fill('food-edit-name', 'abricots au sirop');
    assert.match(list.children[0].textContent, /Abricot.*sirop/);
    list.children[0].click();
    assert.equal(app.field('food-value-grammes').value, '100');
    assert.equal(app.field('food-value-kcal').value, '62');
    app.submit('food-edit-form');
    assert.doesNotMatch(app.text('draft-analysis-result'), /Pain complet/);
});

function foodApiApp(t) {
    const calls = [], saved = [];
    const app = openApp(t, {capture:{
        captureMealPhoto() {}, pickMealPhoto() {}, photoMealsForDay: () => '[]',
        savePhotoMeal: () => true, saveAnalyzedMeal: (...args) => {saved.push(args);return true;},
        deletePhotoMeal: () => true, supportsMealAnalysis: () => true,
        hasApiKey: () => true, analyzeMeal: (...args) => calls.push(args)
    }});
    const result = (request, status, aliments = []) => {
        const win = app.document.defaultView;
        win.dispatchEvent(new win.CustomEvent('nutrition-analysis',
            {detail:{request,status,result:{aliments,note:''}}}));
    };
    const pick = name => app.document.querySelector('[aria-label="Modifier ' + name + '"]').click();
    return {app,calls,result,saved,pick};
}
test('une correction hors base envoie seulement le nom et le poids, puis remplace une seule ligne', t => {
    const {app,calls,result,saved,pick} = foodApiApp(t);
    app.fill('draft-note','Mon repas privé');
    app.click('draft-analyze');
    result(calls[0][0], 'ok', [
        {aliment:'Saucisse',categorie:'proteines',grammes:100,kcal:240,lipides:21},
        {aliment:'Pommes de terre',categorie:'feculents',grammes:150,kcal:110}
    ]);
    pick('Saucisse');
    app.fill('food-edit-name','Bouteffa');
    app.fill('food-value-grammes','120');
    assert.equal(calls.length,1,'no call while typing');
    app.submit('food-edit-form');
    app.submit('food-edit-form');
    assert.equal(calls.length,2,'double validation must not start a second request');
    assert.match(calls[1][1], /Aliment unique.*Boutefas/);
    assert.match(calls[1][1], /120 g/);
    assert.doesNotMatch(calls[1][1], /repas privé|Pommes de terre/);
    assert.equal(calls[1][2],'');
    result(calls[1][0], 'ok', [{aliment:'Boutefas',categorie:'proteines',grammes:100,kcal:320,lipides:28,proteines:14}]);
    assert.equal(app.field('food-edit').open,false);
    app.submit('draft-form');
    const rows = JSON.parse(saved[0].at(-1)).aliments;
    assert.deepEqual(rows.map(r => [r.aliment,r.grammes,r.kcal]),[['Boutefas',120,384],['Pommes de terre',150,110]]);
    assert.equal(rows[0].lipides,33.6);
    assert.equal(rows[0].fibres,null);
});
test('poids seul et nom exact local ne consomment pas l’API, même clé configurée', t => {
    const {app,calls,pick} = foodApiApp(t);
    app.click('draft-add-food');
    app.fill('food-edit-name','Pain complet');
    app.fill('food-value-grammes','100');
    app.submit('food-edit-form');
    assert.equal(calls.length,0);
    pick('Pain complet');
    assert.equal(app.field('food-value-kcal').value,'213');
    app.fill('food-value-grammes','50');
    assert.equal(app.field('food-value-kcal').value,'106.5');
    app.submit('food-edit-form');
    assert.equal(calls.length,0);
});
test('sur erreur rien n’est écrasé et le texte libre reste enregistré sans relance', t => {
    const {app,calls,result,pick} = foodApiApp(t);
    app.click('draft-add-food');
    app.fill('food-edit-name','Pain complet');
    app.submit('food-edit-form');
    pick('Pain complet');
    app.fill('food-edit-name','Nom spécial sans fiche');
    app.submit('food-edit-form');
    result(calls[0][0],'quota');
    assert.equal(app.field('food-edit').open,true);
    assert.match(app.text('draft-analysis-result'),/Pain complet/);
    assert.match(app.text('food-edit-feedback'),/Quota API/);
    app.click('food-edit-free');
    assert.match(app.text('draft-analysis-result'),/Nom spécial sans fiche/);
    assert.equal(calls.length,1);
});
test('annuler ou fermer ignore une estimation retardée, sans toucher au repas', t => {
    const {app,calls,result,pick} = foodApiApp(t);
    app.click('draft-add-food');
    app.fill('food-edit-name','Pain complet');
    app.submit('food-edit-form');
    pick('Pain complet');
    app.fill('food-edit-name','Nom spécial sans fiche');
    app.submit('food-edit-form');
    app.click('food-edit-cancel');
    result(calls[0][0],'ok',[{aliment:'Autre',grammes:100,kcal:100}]);
    assert.match(app.text('draft-analysis-result'),/Pain complet/);
    assert.doesNotMatch(app.text('draft-analysis-result'),/Nom spécial/);
});
test('photo : le contexte individuel conserve le poids explicite, sans second appel', t => {
    const {app,calls} = foodApiApp(t);
    // Enter an explicit quantity, attach a photo through the native bridge, then analyze.
    app.document.defaultView.NutritionHost.captureMealPhoto = n =>
        app.photo({request:n,status:'ready',photo:'data:image/jpeg;base64,YWJj'});
    app.fill('draft-note','Fondue : 160 g de fromage');
    app.click('draft-camera');
    app.click('draft-analyze');
    assert.equal(calls.length,1);
    assert.match(calls[0][1], /portion individuelle habituelle/);
    assert.match(calls[0][1], /Les quantités explicitement indiquées prévalent/);
    assert.match(calls[0][1], /Fondue : 160 g de fromage/);
    assert.equal(calls[0][2],'data:image/jpeg;base64,YWJj');
});

test('un aliment inconnu sans clé garde son poids, sans réutiliser les anciennes macros ni appeler le réseau', t => {
    const {app,calls,pick} = foodApiApp(t);
    app.document.defaultView.NutritionHost.hasApiKey = () => false;
    app.click('draft-add-food');
    app.fill('food-edit-name','Pain complet');
    app.submit('food-edit-form');
    pick('Pain complet');
    app.fill('food-edit-name','Nouvelle recette maison sans fiche');
    app.fill('food-value-grammes','120');
    app.submit('food-edit-form');
    assert.match(app.text('food-edit-feedback'),/Clé API manquante/);
    assert.equal(calls.length,0);
    app.click('food-edit-free');
    pick('Nouvelle recette maison sans fiche');
    assert.equal(app.field('food-value-grammes').value,'120');
    assert.equal(app.field('food-value-kcal').value,'');
});

test('une correction sans poids demande une portion individuelle et conserve le résultat unique', t => {
    const {app,calls,result,pick} = foodApiApp(t);
    app.click('draft-add-food');
    app.fill('food-edit-name','Recette maison sans fiche');
    assert.equal(app.text('food-edit-confirm'),'Estimer et valider');
    app.submit('food-edit-form');
    assert.match(calls[0][1], /une portion individuelle habituelle/);
    result(calls[0][0], 'ok', [{aliment:'Recette maison',grammes:150,kcal:275}]);
    pick('Recette maison');
    assert.equal(app.field('food-value-grammes').value,'150');
    assert.equal(app.field('food-value-kcal').value,'275');
});

test('une réponse ambiguë à plusieurs lignes ne se substitue pas à l’aliment corrigé', t => {
    const {app,calls,result,pick} = foodApiApp(t);
    app.click('draft-add-food');
    app.fill('food-edit-name','Pain complet');
    app.submit('food-edit-form');
    pick('Pain complet');
    app.fill('food-edit-name','Aliment composite non catalogué');
    app.submit('food-edit-form');
    result(calls[0][0], 'ok', [{aliment:'Ingrédient A',grammes:150,kcal:275},{aliment:'Ingrédient B',grammes:35,kcal:53}]);
    assert.equal(app.field('food-edit').open, true);
    assert.match(app.text('draft-analysis-result'), /Pain complet/);
    assert.match(app.text('food-edit-feedback'), /Estimation indisponible/);
    assert.equal(calls.length, 1);
});

function photoFondue(t, note, aliments) {
    const {app,calls,result,pick} = foodApiApp(t);
    app.document.defaultView.NutritionHost.captureMealPhoto = n =>
        app.photo({request:n,status:'ready',photo:'data:image/jpeg;base64,YWJj'});
    if (note) app.fill('draft-note',note);
    app.click('draft-camera');
    app.click('draft-analyze');
    result(calls[0][0],'ok',aliments);
    return {app,calls,pick};
}
const fondueFixture = () => [
    {aliment:'Pain (morceaux pour la fondue)',categorie:'feculents',grammes:120,kcal:320,glucides:76},
    {aliment:'Fondue au fromage',categorie:'plats',grammes:350,kcal:850,proteines:40,lipides:69,fibres:null}
];
test('capture réelle rejouée : les 350 g de fondue sont ramenés à un repère individuel, pas le pain', t => {
    const {app,calls,pick} = photoFondue(t,'',fondueFixture());
    assert.match(app.text('draft-analysis-status'), /portion individuelle par défaut/);
    assert.match(app.text('draft-analysis-result'), /757 kcal/);
    pick('Fondue au fromage');
    assert.equal(app.field('food-value-grammes').value,'180');
    assert.equal(app.field('food-value-kcal').value,'437');
    assert.equal(app.field('food-value-lipides').value,'35.49');
    assert.equal(app.field('food-value-fibres').value,'');
    app.click('food-edit-cancel');
    pick('Pain (morceaux pour la fondue)');
    assert.equal(app.field('food-value-grammes').value,'120');
    assert.equal(app.field('food-value-kcal').value,'320');
    assert.equal(calls.length,1);
});
test('un poids explicitement donné n’est pas plafonné par le repère individuel', t => {
    const {app,calls,pick} = photoFondue(t,'350 g de fondue au fromage, 120 g de pain',fondueFixture());
    pick('Fondue au fromage');
    assert.equal(app.field('food-value-grammes').value,'350');
    assert.equal(calls.length,1);
});
test('fondue chinoise, petite portion et plats ambigus restent hors du garde-fou', t => {
    const items = fondueFixture();
    items[1].aliment='Fondue chinoise';
    items.push({aliment:'Fondue moitié-moitié, préparée',categorie:'plats',grammes:150,kcal:438});
    items.push({aliment:'Fondue au fromage et pain',categorie:'plats',grammes:350,kcal:950});
    const {app,pick} = photoFondue(t,'',items);
    for (const [label,weight] of [['Fondue chinoise','350'],['Fondue moitié-moitié, préparée','150'],
        ['Fondue au fromage et pain','350']]) {
        pick(label);
        assert.equal(app.field('food-value-grammes').value,weight);
        app.click('food-edit-cancel');
    }
});

test('Bouteffa en texte libre est explicité dans le même appel, poids et accompagnement préservés', t => {
    const {app,calls,result} = foodApiApp(t);
    app.fill('draft-note','Bouteffa 120 g et pommes de terre');
    app.click('draft-analyze');
    assert.equal(calls.length,1);
    assert.match(calls[0][1],/Boutefas \(charcuterie vaudoise et fribourgeoise de porc fumé, consommée cuite\) 120 g et pommes de terre/);
    assert.equal(calls[0][2],'');
    assert.equal(app.field('draft-note').value,'Boutefas 120 g et pommes de terre');
    result(calls[0][0],'ok',[]);
    assert.match(app.text('draft-analysis-status'),/L’IA n’a rien reconnu/);
    assert.equal(calls.length,1,'no paid retry on empty response');
});

test('faute de frappe plausible : plusieurs fiches, aucun choix imposé et aucun appel avant le choix', t => {
    const {app,calls} = foodApiApp(t);
    const win=app.document.defaultView;
    const old=win.setTimeout;
    let timer;
    win.setTimeout = (fn, ms, ...x) => {
        if (ms===3000) {timer=fn;return 999;}
        return old(fn,ms,...x);
    };
    app.fill('draft-note','brocolu 120 g');
    assert.equal(app.field('draft-note').value,'brocolu 120 g');
    assert.equal(app.visible('draft-spelling'),true);
    const options=app.field('draft-spelling-options').querySelectorAll('button');
    assert.ok(options.length>=2);
    assert.match(options[0].textContent,/Brocoli/i);
    assert.equal(calls.length,0);
    assert.equal(timer,undefined);
    options[0].click();
    assert.match(app.field('draft-note').value,/Brocoli.*120 g/i);
    assert.equal(app.visible('draft-spelling'),false);
    assert.ok(timer);
    timer();
    assert.equal(calls.length,1);
});

test('faute dans l’éditeur : les suggestions restent des fiches officielles et peuvent être ignorées', t => {
    const {app,calls} = foodApiApp(t);
    app.click('draft-add-food');
    app.fill('food-edit-name','crevetes');
    const list=app.field('food-edit-suggestions');
    assert.equal(list.hidden,false);
    assert.match(list.firstElementChild.textContent,/Crevettes/i);
    assert.equal(app.field('food-edit-name').value,'crevetes');
    list.firstElementChild.click();
    app.submit('food-edit-form');
    assert.equal(calls.length,0);
    assert.match(app.text('draft-analysis-result'),/Crevettes/);
});

test('le poids d’un Bouteffa déjà estimé se recalcule sans appel et sa graphie se corrige', t => {
    const {app,calls,result,pick} = foodApiApp(t);
    app.fill('draft-note','Saucisse et pommes de terre');
    app.click('draft-analyze');
    result(calls[0][0],'ok',[{aliment:'Bouteffa',categorie:'proteines',grammes:120,kcal:384}]);
    pick('Boutefas');
    app.fill('food-value-grammes','60');
    app.submit('food-edit-form');
    assert.equal(calls.length,1);
    pick('Boutefas');
    assert.equal(app.field('food-value-kcal').value,'192');
});

test('archive complète et mise à jour ne jettent pas un repas ouvert', t => {
    const backup=[], updates=[];
    const app = openApp(t,{capture:{
        captureMealPhoto() {}, pickMealPhoto() {}, photoMealsForDay: () => '[]',
        savePhotoMeal: () => true, deletePhotoMeal: () => true,
        fullBackup: restore=>backup.push(restore),
        updateInfo: () => '{"version":22,"status":"available"}',
        applyUpdate: () => updates.push('apply')
    }});
    app.fill('draft-note','Repas à conserver');
    app.click('settings-button');
    app.click('check-update');
    app.click('export-full');
    assert.deepEqual(updates,[]);
    assert.deepEqual(backup,[]);
    assert.match(app.text('update-status'),/repas en cours/);
    app.back();
    app.submit('draft-form');
    app.click('settings-button');
    app.click('export-full');
    app.click('import-full');
    assert.deepEqual(backup,[false,true]);
    app.click('check-update');
    assert.deepEqual(updates,['apply']);
});

test('un aliment n’est appris qu’après avoir enregistré le repas puis fonctionne hors API', t => {
    const cache={};
    let batches=0;
    const app=openApp(t,{capture:{
        captureMealPhoto() {}, pickMealPhoto() {}, photoMealsForDay:()=> '[]',
        savePhotoMeal:()=>true,saveAnalyzedMeal:()=>true,deletePhotoMeal:()=>true,
        supportsMealAnalysis:()=>true,hasApiKey:()=>true,
        analyzeMeal(){assert.fail('un aliment mémorisé ne doit pas appeler l’API');},
        personalFoods:()=>JSON.stringify(cache),
        rememberFoods(payload) {
            const {aliments:rows}=JSON.parse(payload);
            assert.equal(rows.length,1);
            assert.equal(rows[0].aliment,'Boutefas');
            cache.boutefas={name:'Boutefas',category:'proteines',portion:120,per100g:{kcal:320}};
            batches++;
            return true;
        }
    }});
    app.click('draft-add-food');
    app.fill('food-edit-name','Boutefas');
    app.fill('food-value-grammes','120');
    app.fill('food-value-kcal','384');
    app.submit('food-edit-form');
    assert.equal(batches,0);
    app.submit('draft-form');
    assert.equal(batches,1);
    app.click('draft-add-food');
    app.fill('food-edit-name','Boutefas');
    app.fill('food-value-grammes','60');
    app.submit('food-edit-form');
    app.document.querySelector('[aria-label="Modifier Boutefas"]').click();
    assert.equal(app.field('food-value-grammes').value,'60');
    assert.equal(app.field('food-value-kcal').value,'192');
    app.click('food-edit-cancel');
    app.submit('draft-form');
    assert.equal(batches,1);
});

test('le parcours Bouttefa apprend le nom corrigé avec le repas et le réutilise après réouverture', t => {
    const cache={}, calls=[], log=[];
    let remembered=0;
    const capture = {
        captureMealPhoto(){},pickMealPhoto(){},savePhotoMeal:()=>true,deletePhotoMeal:()=>true,
        photoMealsForDay:()=>JSON.stringify(log),
        saveAnalyzedMeal(id,day,time,note,photo,json){
            log.push({id:String(log.length+1),day,time,note,photo,nutrition:JSON.parse(json)});
            return true;
        },
        supportsMealAnalysis:()=>true,hasApiKey:()=>true,analyzeMeal:(...args)=>calls.push(args),
        personalFoods:()=>JSON.stringify(cache),
        rememberFoods(json){
            for(const r of JSON.parse(json).aliments) {
                assert.equal(r.aliment,'Boutefas');
                cache.boutefas={name:r.aliment,category:r.categorie,portion:r.grammes,per100g:{kcal:100*r.kcal/r.grammes}};
                remembered++;
            }
            return true;
        }
    };
    const app=openApp(t,{capture});
    app.fill('draft-note','Bouttefa');
    app.click('draft-analyze');
    assert.match(calls[0][1],/Boutefas .*porc fumé/);
    const win=app.document.defaultView;
    win.dispatchEvent(new win.CustomEvent('nutrition-analysis',{detail:{request:calls[0][0],status:'ok',
        result:{aliments:[{aliment:'Bouttefa',categorie:'proteines',grammes:100,kcal:260}]}}}));
    assert.equal(remembered,0);
    app.submit('draft-form');
    assert.equal(log[0].note,'Boutefas');
    assert.equal(log[0].nutrition.aliments[0].aliment,'Boutefas');
    assert.equal(remembered,1);
    assert.match(app.text('photo-log'),/Boutefas/);

    const reopened=openApp(t,{capture:{...capture,hasApiKey:()=>false}});
    reopened.fill('draft-note','Bout');
    assert.equal(reopened.field('draft-spelling-options').firstElementChild.textContent,'Boutefas');
    reopened.field('draft-spelling-options').firstElementChild.click();
    assert.match(reopened.text('draft-analysis-status'),/aucun appel/);
    reopened.fill('draft-note','Bouttefa 50 g');
    reopened.submit('draft-form'); // immediate save without waiting for the debounce
    assert.equal(log[1].nutrition.aliments[0].kcal,130);
    assert.equal(log[1].nutrition.aliments[0].grammes,50);
    assert.equal(calls.length,1);
    assert.equal(remembered,1);
});

test('un repas ancien estimé corrige le libellé et nourrit le catalogue sans réécrire le journal', t=>{
    const old={id:'old-b',time:'19:32',note:'Bouttefa',photo:'',
        nutrition:{aliments:[{aliment:'Bouttefa',categorie:'proteines',grammes:100,kcal:260}]}};
    const writes=[];
    let cached={};
    const app=openApp(t,{capture:{
        captureMealPhoto(){},pickMealPhoto(){},photoMealsForDay:()=>JSON.stringify([old]),
        savePhotoMeal:()=>false,saveAnalyzedMeal:()=>assert.fail('ne réécrit pas le repas'),
        deletePhotoMeal:()=>false,supportsMealAnalysis:()=>true,hasApiKey:()=>false,
        analyzeMeal:()=>assert.fail('pas d’appel API'),personalFoods:()=>JSON.stringify(cached),
        rememberFoods(json) {
            const rows=JSON.parse(json).aliments;
            writes.push(rows);
            cached.boutefas={name:'Boutefas',category:'proteines',portion:100,per100g:{kcal:260}};
            return true;
        }
    }});
    assert.match(app.text('photo-log'),/Boutefas/);
    assert.equal(writes.length,1);
    assert.equal(writes[0][0].aliment,'Boutefas');
    assert.equal(old.note,'Bouttefa');
    app.fill('draft-note','Boutefa 60 g');
    app.click('draft-analyze');
    assert.match(app.text('draft-analysis-result'),/156 kcal/);
});

test('la photo demande des unités naturelles ; 2 tranches deviennent 1 sans nouvel appel ni fausse macro', t=>{
    const {app,calls,result,pick,saved} = foodApiApp(t);
    app.fill('draft-note','Tartine au beurre');
    app.click('draft-analyze');
    assert.match(calls[0][1],/Pain \(2 tranches\)/);
    assert.match(calls[0][1],/Grammes et nutriments doivent décrire la même portion/);
    result(calls[0][0],'ok', [{aliment:'Pain (2 tranches)',categorie:'feculents',grammes:80,kcal:200,
        proteines:8,fibres:null}, {aliment:'Beurre',categorie:'sauces',grammes:20,kcal:148}]);
    assert.match(app.text('draft-analysis-result'),/2 tranches/);
    pick('Pain (2 tranches)');
    assert.deepEqual([...app.field('food-portion-choices').children].map(b=>b.textContent),['1 tranche','2 tranches','3 tranches']);
    assert.notEqual(app.field('food-value-grammes').closest('details'),null);
    app.field('food-portion-choices').firstElementChild.click();
    assert.equal(app.field('food-value-grammes').value,'40');
    assert.equal(app.field('food-value-kcal').value,'100');
    assert.equal(app.field('food-value-proteines').value,'4');
    assert.equal(app.field('food-value-fibres').value,'');
    app.submit('food-edit-form');
    app.submit('draft-form');
    const rows=JSON.parse(saved[0].at(-1)).aliments;
    assert.deepEqual(rows.map(r=>[r.aliment,r.kcal]),[['Pain (1 tranche)',100],['Beurre',148]]);
    assert.equal(calls.length,1);
});

test('le quart et le huitième de la même quiche se recalculent uniquement après confirmation', t=>{
    const rows=[
        {id:'small',time:'19:58',note:'',photo:'',nutrition:{aliments:[
            {aliment:'Quiche aux épinards (1/8 de quiche)',grammes:125,kcal:260,proteines:10,categorie:'plats'}
        ]}},
        {id:'big',time:'19:37',note:'',photo:'',nutrition:{aliments:[
            {aliment:'Quiche aux épinards (1/4 de quiche)',grammes:140,kcal:290,proteines:12,categorie:'plats'}
        ]}}
    ];
    const saves=[], learned=[];
    const app=openApp(t,{capture:{
        captureMealPhoto(){},pickMealPhoto(){},savePhotoMeal:()=>false,deletePhotoMeal:()=>false,
        photoMealsForDay:()=>JSON.stringify(rows),saveAnalyzedMeal:(...a)=>{saves.push(a);return true;},
        supportsMealAnalysis:()=>true,hasApiKey:()=>true,
        analyzeMeal:()=>assert.fail('pas de requête pour un changement de portion'),
        personalFoods:()=>JSON.stringify(Object.fromEntries(learned.map(r=>['quiche aux epinards',{
            name:r.aliment,portion:r.grammes,category:r.categorie,per100g:{kcal:r.kcal*100/r.grammes}}]))),
        rememberFoods(json){learned.push(...JSON.parse(json).aliments);return true;}
    }});
    app.field('photo-log').querySelector('[aria-label="Modifier Quiche aux épinards (1/8 de quiche)"]').click();
    app.field('draft-analysis-result').querySelector('[aria-label="Modifier Quiche aux épinards (1/8 de quiche)"]').click();
    assert.deepEqual([...app.field('food-portion-choices').children].map(x=>x.textContent),['⅛','¼','½']);
    assert.equal(app.field('food-value-kcal').value,'260');
    assert.match(app.text('food-portion-reference'),/19:37/);
    app.click('food-portion-reference');
    assert.equal(app.field('food-value-kcal').value,'145');
    assert.equal(app.field('food-value-proteines').value,'6');
    assert.equal(app.field('food-value-grammes').value,'70');
    app.field('food-portion-choices').children[1].click();
    assert.equal(app.field('food-value-kcal').value,'290');
    app.field('food-portion-choices').children[0].click();
    app.submit('food-edit-form');
    app.submit('draft-form');
    assert.equal(saves[0][0],'small');
    const r=JSON.parse(saves[0].at(-1)).aliments[0];
    assert.equal(r.aliment,'Quiche aux épinards (⅛ de quiche)');
    assert.equal(r.kcal,145);
    assert.equal(learned[0].aliment,'Quiche aux épinards');
    assert.equal(rows[0].nutrition.aliments[0].kcal,260);
});

test('une correction manuelle du poids retire la fraction estimée plutôt que donner un faux repère', t=>{
    const {app,calls,result,pick,saved}=foodApiApp(t);
    app.fill('draft-note','Soupe');
    app.click('draft-analyze');
    result(calls[0][0],'ok',[{aliment:'Soupe (1 bol)',categorie:'plats',grammes:240,kcal:120}]);
    pick('Soupe (1 bol)');
    app.fill('food-value-grammes','300');
    app.submit('food-edit-form'); app.submit('draft-form');
    const r=JSON.parse(saved[0].at(-1)).aliments[0];
    assert.equal(r.aliment,'Soupe');
    assert.equal(r.kcal,150);
    assert.equal(calls.length,1);
});

test('quiche mémorisée : poids par défaut et base pour 100 g affichés sans attribuer une source inconnue', t=>{
    const journal=[];
    const app = openApp(t,{capture:{
        captureMealPhoto(){},pickMealPhoto(){},photoMealsForDay:()=> '[]',
        savePhotoMeal:()=>false,saveAnalyzedMeal:(...a)=>{journal.push(JSON.parse(a.at(-1)));return true;},deletePhotoMeal:()=>true,
        supportsMealAnalysis:()=>true,hasApiKey:()=>true,analyzeMeal:()=>assert.fail('ne doit pas appeler l’IA'),
        personalFoods:()=>JSON.stringify({quiche:{name:'Quiche aux épinards',category:'plats',portion:160,per100g:{kcal:200}}})
    }});
    app.fill('draft-note','Quiche aux épinards');
    app.click('draft-analyze');
    const result = app.field('draft-analysis-result');
    assert.match(result.querySelector('.nutrition-basis').textContent,/≈ 200 kcal \/ 100 g · portion mémorisée/);
    assert.match(result.textContent,/160 g · ≈ 320 kcal/);
    app.submit('draft-form');
    assert.match(journal[0].note,/Origine des valeurs non enregistrée/);
    app.fill('draft-note','Quiche aux épinards 80 g');
    app.click('draft-analyze');
    assert.match(result.querySelector('.nutrition-basis').textContent,/≈ 200 kcal \/ 100 g · poids saisi/);
    assert.match(result.textContent,/80 g · ≈ 160 kcal/);
    app.document.querySelector('[aria-label="Modifier Quiche aux épinards"]').click();
    app.fill('food-value-grammes','100');
    app.submit('food-edit-form');
    app.submit('draft-form');
    assert.equal(journal[1].aliments[0].kcal,200);
    assert.doesNotMatch(journal[1].note,/80 g/);
});

test('la base d’un résultat IA est distinguée du catalogue et l’annotation maximale reste acceptée', t=>{
    const {app,calls,result}=photoFondue(t,'Bouteffa '+ 'a'.repeat(286),[
        {aliment:'Plat maison',categorie:'plats',grammes:130,kcal:150}
    ]);
    assert.ok(calls[0][1].length <= 1000);
    assert.match(calls[0][1],/repère visible/);
    assert.match(app.field('draft-analysis-result').querySelector('.nutrition-basis').textContent,/d’après la photo/);
});

// Night batch, passage 1: JSON round trips deliberately create fresh Android objects.
// A saved photo alone never proves the provenance of each food.
function nightRoundTrip(t, {remembered = false} = {}) {
    const journal = [];
    const capture = {
        captureMealPhoto(){}, pickMealPhoto(){}, deletePhotoMeal:()=>true,
        photoMealsForDay:()=>JSON.stringify(journal), savePhotoMeal:()=>false,
        saveAnalyzedMeal(id,date,time,note,photo,json) {
            const row={id:id || 'synthetic-night',date,time,note,photo,nutrition:JSON.parse(json)};
            const index=journal.findIndex(x=>x.id===row.id);
            if(index<0) journal.push(row); else journal[index]=row;
            return true;
        },
        supportsMealAnalysis:()=>true,hasApiKey:()=>true,
        analyzeMeal:(...args)=>calls.push(args),
        personalFoods:()=>JSON.stringify(remembered ? {
            quiche:{name:'Quiche aux épinards',category:'plats',portion:160,per100g:{kcal:200,proteines:0,fibres:null}}
        } : {})
    };
    const calls=[];
    const app=openApp(t,{capture});
    if(remembered) {
        app.fill('draft-note','Quiche aux épinards');
        app.click('draft-analyze');
    } else {
        app.document.defaultView.NutritionHost.captureMealPhoto=n=>
            app.photo({request:n,status:'ready',photo:'data:image/jpeg;base64,YWJj'});
        app.click('draft-camera'); app.click('draft-analyze');
        const win=app.document.defaultView;
        win.dispatchEvent(new win.CustomEvent('nutrition-analysis',{detail:{request:calls[0][0],status:'ok',
            result:{aliments:[{aliment:'Quiche aux épinards',categorie:'plats',grammes:160,kcal:320,proteines:0,fibres:null}],note:''}}}));
    }
    assert.ok(app.field('draft-analysis-result').querySelector('.nutrition-basis'));
    app.submit('draft-form');
    const reopened=openApp(t,{capture});
    reopened.field('photo-log').querySelector('button').click();
    return {app:reopened,journal,calls};
}

test('nuit : quiche mémorisée, le repère reste visible après sauvegarde JSON et crayon',t=>{
    const {app,journal,calls}=nightRoundTrip(t,{remembered:true});
    assert.match(journal[0].nutrition.note,/Origine des valeurs non enregistrée/);
    assert.equal(calls.length,0);
    const basis=app.field('draft-analysis-result').querySelector('.nutrition-basis');
    assert.ok(basis,'repère visible après relecture Android');
    assert.match(basis.textContent,/100 g/);
    assert.doesNotMatch(basis.textContent,/OSAV|mesuré|d’après la photo/);
});

test('nuit : photo sauvegardée, réouverture honnête sans provenance inventée',t=>{
    const {app,journal,calls}=nightRoundTrip(t);
    assert.equal(journal[0].nutrition.note,'');
    assert.equal(calls.length,1);
    const basis=app.field('draft-analysis-result').querySelector('.nutrition-basis');
    assert.ok(basis,'origine inconnue explicite après relecture Android');
    assert.doesNotMatch(basis.textContent,/d’après la photo|poids mesuré|OSAV/);
});

test('nuit : sauvegarde JSON conserve zéro, inconnue et valeurs de la quiche',t=>{
    const {app,journal}=nightRoundTrip(t);
    app.field('draft-analysis-result').querySelector('[aria-label="Modifier Quiche aux épinards"]').click();
    assert.equal(app.field('food-value-proteines').value,'0');
    assert.equal(app.field('food-value-fibres').value,'');
    app.fill('food-value-grammes','80');
    assert.equal(app.field('food-value-kcal').value,'160');
    assert.equal(app.field('food-value-proteines').value,'0');
    assert.equal(app.field('food-value-fibres').value,'');
    app.submit('food-edit-form'); app.submit('draft-form');
    const row=journal[0].nutrition.aliments[0];
    assert.equal(row.grammes,80); assert.equal(row.kcal,160);
    assert.equal(row.proteines,0); assert.equal(row.fibres,null);
    assert.equal(journal.length,1);
});

test('nuit : une ancienne note mémorisée ne devient pas un faux repère après édition',t=>{
    const {app,journal}=nightRoundTrip(t,{remembered:true});
    app.field('draft-analysis-result').querySelector('[aria-label="Modifier Quiche aux épinards"]').click();
    app.fill('food-value-grammes','80');
    app.submit('food-edit-form'); app.submit('draft-form');
    assert.equal(journal[0].nutrition.aliments[0].grammes,80);
    assert.doesNotMatch(journal[0].nutrition.note,/160 g|320 kcal/);
});

function nightSavedApp(t, note, foods) {
    const journal=[{id:'synthetic-saved',date:today,time:'19:00',note:'Repas synthétique',
        photo:'data:image/jpeg;base64,YWJj',nutrition:{aliments:foods,note}}];
    const capture={
        captureMealPhoto(){},pickMealPhoto(){},deletePhotoMeal:()=>true,savePhotoMeal:()=>false,
        photoMealsForDay:()=>JSON.stringify(journal),supportsMealAnalysis:()=>true,hasApiKey:()=>false,
        analyzeMeal:()=>assert.fail('aucun appel après réouverture'),
        saveAnalyzedMeal(id,date,time,note,photo,json){
            journal[0]={id,date,time,note,photo,nutrition:JSON.parse(json)};return true;
        }
    };
    const app=openApp(t,{capture});
    app.field('photo-log').querySelector('button').click();
    return {app,journal,capture};
}
const nightQuiche = (extra={}) => ({aliment:'Quiche aux épinards',categorie:'plats',grammes:160,kcal:320,...extra});
const nightRememberedNote = 'Mes aliments : 160 g, portion mémorisée · ≈ 200 kcal / 100 g. Origine des valeurs non enregistrée.';

test('nuit : un repère ancien contradictoire ou global ne s’attribue à aucun aliment',t=>{
    for(const foods of [
        [nightQuiche({grammes:80,kcal:160})],
        [nightQuiche({kcal:400})],
        [nightQuiche({grammes:0,kcal:0})],
        [nightQuiche(),{aliment:'Pain',categorie:'feculents',grammes:40,kcal:100}]
    ]) {
        const {app}=nightSavedApp(t,nightRememberedNote,foods);
        const result=app.field('draft-analysis-result');
        assert.doesNotMatch(result.textContent,/portion mémorisée|200 kcal \/ 100 g|Infinity|NaN/);
        for(const basis of result.querySelectorAll('.nutrition-basis'))
            assert.match(basis.textContent,/Origine des valeurs non enregistrée/);
    }
});

test('nuit : poids saisi, énergie nulle et énergie inconnue sont relus sans division abusive',t=>{
    for(const [kcal,energy] of [[0,'≈ 0 kcal / 100 g'],[null,'calories inconnues']]) {
        const note=`Mes aliments : 160 g, poids saisi · ${energy}. Origine des valeurs non enregistrée.`;
        const {app}=nightSavedApp(t,note,[nightQuiche({kcal})]);
        const basis=app.field('draft-analysis-result').querySelector('.nutrition-basis');
        assert.ok(basis.textContent.includes(energy));
        assert.match(basis.textContent,/poids saisi \(note conservée\)/);
        assert.doesNotMatch(basis.textContent,/portion mémorisée|mesuré/);
    }
});

test('nuit : édition des calories invalide le repère même si le poids ne change pas',t=>{
    const {app,journal,capture}=nightSavedApp(t,nightRememberedNote,[nightQuiche()]);
    app.field('draft-analysis-result').querySelector('[aria-label="Modifier Quiche aux épinards"]').click();
    app.fill('food-value-kcal','400');
    app.submit('food-edit-form'); app.submit('draft-form');
    assert.equal(journal[0].nutrition.aliments[0].kcal,400);
    assert.doesNotMatch(journal[0].nutrition.note,/portion mémorisée|200 kcal/);
    const again=openApp(t,{capture});
    again.field('photo-log').querySelector('button').click();
    assert.doesNotMatch(again.text('draft-analysis-result'),/portion mémorisée|200 kcal/);
});

test('nuit : ajouter ou supprimer un aliment retire le repère global généré',t=>{
    const add=nightSavedApp(t,nightRememberedNote,[nightQuiche()]);
    add.app.click('draft-add-food');
    add.app.fill('food-edit-name','Aliment synthétique');
    add.app.fill('food-value-grammes','50');
    add.app.fill('food-value-kcal','100');
    add.app.submit('food-edit-form'); add.app.submit('draft-form');
    assert.equal(add.journal[0].nutrition.aliments.length,2);
    assert.doesNotMatch(add.journal[0].nutrition.note,/portion mémorisée/);

    const del=nightSavedApp(t,nightRememberedNote,[nightQuiche(),
        {aliment:'Pain',categorie:'feculents',grammes:40,kcal:100}]);
    del.app.field('draft-analysis-result').querySelector('[aria-label="Modifier Pain"]').click();
    del.app.click('food-edit-delete'); del.app.submit('draft-form');
    assert.equal(del.journal[0].nutrition.aliments.length,1);
    assert.doesNotMatch(del.journal[0].nutrition.note,/portion mémorisée/);
});

test('nuit : une note libre reste une note, sans devenir une provenance par aliment',t=>{
    const note='Recette familiale ; garniture incertaine. <img src=x onerror=alert(1)>';
    const {app,journal}=nightSavedApp(t,note,[nightQuiche()]);
    assert.ok(app.text('draft-analysis-result').includes(note));
    assert.equal(app.field('draft-analysis-result').querySelector('img'),null);
    assert.match(app.field('draft-analysis-result').querySelector('.nutrition-basis').textContent,/Origine/);
    app.field('draft-analysis-result').querySelector('[aria-label="Modifier Quiche aux épinards"]').click();
    app.fill('food-value-grammes','80');
    app.submit('food-edit-form'); app.submit('draft-form');
    assert.equal(journal[0].nutrition.note,note);
});

test('nuit : annuler une correction ou valider sans changement conserve la note et son repère',t=>{
    const {app,journal,capture}=nightSavedApp(t,nightRememberedNote,[nightQuiche()]);
    const edit=()=>app.field('draft-analysis-result').querySelector('[aria-label="Modifier Quiche aux épinards"]').click();
    edit(); app.fill('food-value-grammes','80'); app.click('food-edit-cancel');
    assert.match(app.field('draft-analysis-result').querySelector('.nutrition-basis').textContent,/note conservée/);
    edit(); app.submit('food-edit-form'); app.submit('draft-form');
    assert.equal(journal[0].nutrition.note,nightRememberedNote);
    assert.equal(journal[0].nutrition.aliments[0].grammes,160);
    const reopened=openApp(t,{capture});
    reopened.field('photo-log').querySelector('button').click();
    assert.match(reopened.field('draft-analysis-result').querySelector('.nutrition-basis').textContent,/note conservée/);
});
