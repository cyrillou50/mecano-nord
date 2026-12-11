/* ==========================================================================
   Équipe — le personnel à gauche, la fiche à droite.

   Reprise fidèle de la V1 : ancienneté au jour près, carrière, formations,
   historique de service replié par semaine, montées de grade, recrutement,
   masquage, réorganisation de la liste.

   Ce qui change : la fiche se lit en trois blocs plutôt qu'en un long
   déroulé, et l'historique de service se replie tout seul sauf la semaine
   en cours — c'est la seule qu'on regarde vraiment.
   ========================================================================== */

(function () {
  "use strict";

  const U = V2UI;
  const $ = s => document.querySelector(s);

  let hote = null, moi = null;
  let brouillon = null;          // copie de travail du catalogue
  let sel = null;
  let filtre = "";   /* repris de la recherche globale au démarrage */
  let peutEditer = false, voitNotes = false, peutAvertir = false;
  let voirMasques = false, ranger = false;
  let vueArchives = false;      /* la liste montre-t-elle les partis ? */
  let tranche = null;           /* tranche du répertoire, en archives */
  let battement = null;

  V2Shell.demarrer({
    page: "equipe",
    titre: "Équipe",
    pret: async function (session, h) {
      filtre = V2Shell.motCherche() || filtre;
      hote = h; moi = session;

      /* La page est ouverte à tous : chacun consulte les fiches. Seuls les
         responsables modifient. */
      peutEditer = V2Shell.peut("promote", "users", "admin");
      voitNotes = V2Shell.peut("staff", "promote", "users", "admin");
      peutAvertir = V2Shell.peut("warn", "admin");

      brouillon = MNStore.clone(MNStore.catalog());
      const premier = visibles()[0];
      sel = premier ? premier.id : null;

      await MNDuty.load(false).catch(() => {});
      dessiner();

      /* Les compteurs de la personne en service avancent à la seconde. */
      clearInterval(battement);
      battement = setInterval(battre, 1000);
      relire();
    }
  });

  /* Les heures affichées viennent du tableau partagé : on le relit, mais
     jamais pendant une réorganisation ou une saisie — on écraserait un
     travail en cours. Le jour compte autant que le tableau : un congé qui
     commence demain ne fait bouger aucune donnée, seulement la date. */
  function relire() {
    setInterval(async () => {
      if (ranger || document.querySelector(".modale-fond")) return;
      const avant = MNDuty.board().updatedAt + "|" + MNDuty.jourLocal();
      await MNDuty.load(true).catch(() => {});
      if (MNDuty.board().updatedAt + "|" + MNDuty.jourLocal() !== avant) dessiner();
    }, document.hidden ? 120000 : 45000);
  }

  function battre() {
    const u = employe(sel);
    if (!u || !MNDuty.isOn(u.id)) return;
    const sem = document.querySelector('[data-vif="semaine"]');
    const tot = document.querySelector('[data-vif="total"]');
    if (sem) sem.textContent = MNDuty.dur(MNDuty.secondsFor(u.id, MNDuty.weekStart()));
    if (tot) tot.textContent = MNDuty.dur(MNDuty.secondsFor(u.id));
    const d = document.querySelector("[data-depuis]");
    if (d) d.textContent = MNDuty.sinceDur(d.dataset.depuis);
  }

  /* ---- Données ------------------------------------------------------------------- */

  const employe = id => brouillon.users.find(u => u.id === id) || null;
  /* Le grade porté dans ce garage-ci. Quelqu'un des deux garages en a un de
     chaque côté : c'est celui d'ici qu'on montre, qu'on trie et qu'on change.
     Lire le grade principal à la place faisait croire qu'une promotion
     n'avait pas pris — elle était enregistrée et les droits la suivaient,
     seul l'écran restait sur l'ancien grade. D'où des montées répétées
     jusqu'à sept fois pour la même personne. */
  const gradeIdIci = u => MNStore.roleIdDe(u, ici());
  const grade = u => brouillon.roles.find(r => r.id === gradeIdIci(u)) ||
    { id: "", name: "Sans grade", color: "#6a6280", perms: [], icon: "" };
  const deuxGarages = u => MNStore.ateliersDe(u).length > 1;

  /* ---- Équipe d'aujourd'hui / archives ----------------------------------------
     Deux populations qui ne se mélangent pas : ceux qui travaillent ici, et
     ceux qui sont passés. La bascule est en tête de liste, pas un filtre
     perdu au milieu — on ne consulte pas les archives par accident. */

  /* On ne voit que l'atelier où l'on travaille — y compris dans les archives :
     un ancien du Sud n'a rien à faire dans le répertoire du Nord. Le bouton de
     bascule en haut de page change de garage. */
  const ici = () => MNAuth.atelier();
  const dIci = u => MNStore.estDeAtelier(u, ici());

  const actifs = () => brouillon.users.filter(u => !MNStore.estArchive(u) && dIci(u));
  const archives = () => brouillon.users.filter(u => MNStore.estArchive(u) && dIci(u));

  /* ---- Ateliers ----------------------------------------------------------------
     Un employé appartient à un garage, à l'autre, ou aux deux. Il n'apparaît
     que là où il travaille ; celui des deux passe de l'un à l'autre avec le
     bouton en haut de page, et y garde son grade. */

  function champAteliers(id, choisis) {
    return '<div class="champ"><span class="champ__label">Ateliers</span>' +
      '<div class="rang" id="' + id + '">' +
        MNStore.ATELIERS.map(a =>
          '<label class="motif"><input type="checkbox" value="' + U.esc(a.id) + '"' +
            (choisis.indexOf(a.id) !== -1 ? " checked" : "") + ">" +
            "<span>" + U.esc(a.nom) + "</span></label>").join("") +
      "</div>" +
      '<p class="champ__aide">Coche les deux pour quelqu\'un qui travaille dans ' +
        "les deux garages : il apparaîtra de chaque côté et passera de l'un à " +
        "l'autre d'un clic.</p></div>";
  }

  /* Le masquage se règle garage par garage : un compte utile au Nord peut
     n'avoir rien à faire dans la liste du Sud. */
  function champMasques(id, u) {
    const m = MNStore.normAteliers(u.masques, []);
    return '<div class="champ"><span class="champ__label">Masquer de l\'onglet Équipe</span>' +
      '<div class="rang" id="' + id + '">' +
        MNStore.ATELIERS.map(a =>
          '<label class="motif"><input type="checkbox" value="' + U.esc(a.id) + '"' +
            (m.indexOf(a.id) !== -1 ? " checked" : "") + ">" +
            "<span>" + U.esc(a.nom) + "</span></label>").join("") +
      "</div>" +
      '<p class="champ__aide">Le compte reste entier : il se connecte, fait ses ' +
        "devis et pointe son service. Il n'apparaît simplement plus dans la liste " +
        "du garage coché.</p></div>";
  }

  const lireMasques = (hote, id) =>
    [].slice.call(hote.querySelectorAll("#" + id + " input:checked")).map(i => i.value);

  /** Au moins un atelier : sans ça la fiche n'existerait plus nulle part. */
  function lireAteliers(hote, id) {
    const l = [].slice.call(hote.querySelectorAll("#" + id + " input:checked"))
      .map(i => i.value);
    return l.length ? l : [ici()];
  }

  /**
   * Le nom de famille : le dernier mot du nom complet. C'est par lui qu'on
   * classe, comme dans n'importe quel répertoire — on cherche « Martin », pas
   * « Rico ». Un nom d'un seul mot est à lui-même son nom de famille.
   */
  const nomFamille = u => {
    const mots = String(u.pseudo || "").trim().split(/\s+/).filter(Boolean);
    return mots.length ? mots[mots.length - 1] : "";
  };

  /* Les archives se lisent par ordre alphabétique de nom de famille ; à nom
     égal, le prénom départage. La liste vivante garde l'ordre de l'atelier. */
  const visibles = () => (vueArchives
    ? archives().slice().sort((a, b) =>
        nomFamille(a).localeCompare(nomFamille(b), "fr", { sensitivity: "base" }) ||
        a.pseudo.localeCompare(b.pseudo, "fr", { sensitivity: "base" }))
    : actifs().filter(u => !MNStore.estMasqueIci(u) || (peutEditer && voirMasques)));

  const masques = () => actifs().filter(u => MNStore.estMasqueIci(u)).length;

  /* Un même prénom et un même nom, ça arrive. La liste doit alors donner de
     quoi les distinguer, sinon on ouvre la fiche de l'autre. */
  const aUnHomonyme = u =>
    brouillon.users.some(x => x.id !== u.id && MNStore.memeNom(x.pseudo, u.pseudo));

  /* ---- Index alphabétique --------------------------------------------------
     Les archives grossissent sans jamais rétrécir. Un répertoire par tranches
     de deux lettres évite de faire défiler tout l'historique de l'atelier
     pour retrouver quelqu'un. */

  const TRANCHES = (function () {
    const t = [];
    for (let i = 0; i < 26; i += 2) {
      const a = String.fromCharCode(97 + i);
      const b = String.fromCharCode(97 + Math.min(25, i + 1));
      t.push({ id: a + "-" + b, nom: a + "-" + b, lettres: a === b ? [a] : [a, b] });
    }
    return t;
  })();

  /** La lettre de classement : l'initiale du nom de famille, sans accent. */
  const initialeDe = u => nomFamille(u)
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .charAt(0).toLowerCase();

  const dansTranche = (u, t) => !t || t.lettres.indexOf(initialeDe(u)) !== -1;

  /**
   * Le répertoire. Une tranche vide reste affichée mais éteinte : la voir
   * grisée dit qu'on a bien cherché au bon endroit, alors qu'une tranche
   * absente laisserait croire à un oubli.
   */
  function indexAlpha(liste, recherche) {
    if (recherche) return "";                 // la recherche fouille tout
    const compte = {};
    liste.forEach(u => {
      const l = initialeDe(u);
      TRANCHES.forEach(t => {
        if (t.lettres.indexOf(l) !== -1) compte[t.id] = (compte[t.id] || 0) + 1;
      });
    });

    return '<div class="alpha">' +
      '<button class="alpha__t' + (tranche ? "" : " est-choisie") + '" data-tr="">Tout</button>' +
      TRANCHES.map(t =>
        '<button class="alpha__t' + (tranche && tranche.id === t.id ? " est-choisie" : "") +
          (compte[t.id] ? "" : " est-vide") + '" data-tr="' + t.id + '"' +
          (compte[t.id]
            ? ' title="' + compte[t.id] + " fiche" + (compte[t.id] > 1 ? "s" : "") + '"'
            : " disabled") + ">" + t.nom + "</button>").join("") +
    "</div>";
  }

  /* ---- Enregistrement -----------------------------------------------------------
     Deux chemins, et l'appelant n'a pas à savoir lequel a servi.

     Quand le serveur tient le catalogue, l'opération part chez lui : le geste
     est visible par toute l'équipe aussitôt, sans publication, et deux
     responsables qui modifient en même temps ne s'écrasent plus.

     Sinon — pas de serveur, version trop ancienne, ou brouillon déjà en
     attente — on écrit dans le brouillon comme avant, et ça partira à la
     prochaine publication. */

  function enregistrer() {
    brouillon = MNStore.saveDraft(brouillon);
    MNAuth.refresh();
    dessiner();
  }

  /**
   * Applique un geste de fiche par le serveur si possible, sinon localement.
   * @param {object} op        l'opération pour le serveur
   * @param {Function} aLaMain ce qu'il faut faire au brouillon à défaut
   * @returns {Promise<{ok:boolean, parServeur:boolean, error?:string}>}
   */
  async function appliquer(op, aLaMain) {
    const r = await MNEquipe.envoyer(op);

    if (r && r.ok) {
      /* Le serveur a rendu le catalogue à jour : on repart de lui. */
      brouillon = MNStore.clone(MNStore.catalog());
      MNAuth.refresh();
      dessiner();
      return { ok: true, parServeur: true };
    }
    if (r && !r.ok) return { ok: false, parServeur: true, error: r.error };

    aLaMain();
    enregistrer();
    return { ok: true, parServeur: false };
  }

  /** Rien à ajouter si c'est déjà en ligne ; sinon on rappelle la publication. */
  /** Le serveur l'a pris tout de suite, ou bien l'envoi suivra tout seul. */
  const suite = r => (r.parServeur || MNGitHub.autoActif()) ? "" : " — pense à publier";

  /* ---- Congés -----------------------------------------------------------------
     La fiche ne montre que l'absence du jour ; les périodes à venir se
     consultent sur la page Service. */

  function congeDuJour(uid) {
    const j = MNDuty.jourLocal();
    return MNDuty.congesOf(uid, true).find(c => c.from <= j && j <= c.to) || null;
  }

  function jourCourt(j) {
    const d = new Date(String(j) + "T12:00:00");   // midi : pas de bascule de fuseau
    if (isNaN(d)) return String(j);
    const o = { day: "numeric", month: "long" };
    if (d.getFullYear() !== new Date().getFullYear()) o.year = "numeric";
    return d.toLocaleDateString("fr-FR", o);
  }

  const retour = uid => {
    const c = congeDuJour(uid);
    return c ? " jusqu'au " + jourCourt(c.to) : "";
  };

  /* ---- Rendu --------------------------------------------------------------------- */

  function dessiner() {
    V2Shell.brouillon(dessiner);
    hote.innerHTML =
      '<div class="duo">' +
        '<aside class="duo__liste" id="e-liste"></aside>' +
        '<section class="duo__fiche" id="e-fiche"></section>' +
      "</div>";
    liste();
    fiche();
  }

  function liste() {
    const z = $("#e-liste");
    /* La liste défile dans son propre cadre : la reconstruire remet ce cadre
       en haut. Sans ce report, une flèche de rangement ou une frappe dans la
       recherche ramènerait au premier nom à chaque fois. */
    const avant = z.querySelector(".duo__corps");
    const defile = avant ? avant.scrollTop : 0;
    const f = filtre.toLowerCase();
    const base = visibles().filter(u =>
      !f || u.pseudo.toLowerCase().indexOf(f) !== -1 ||
      grade(u).name.toLowerCase().indexOf(f) !== -1);
    /* La tranche s'applique aux seules archives, et cède devant une
       recherche : chercher un nom précis doit fouiller tout le répertoire. */
    const l = (vueArchives && !f) ? base.filter(u => dansTranche(u, tranche)) : base;
    const nm = masques();
    const nArch = archives().length;

    /* Réorganiser n'a de sens que sur la liste vivante, entière et sans filtre. */
    const trie = peutEditer && ranger && !filtre && !vueArchives;

    z.innerHTML =
      '<div class="duo__filtres">' +
        /* Toujours visible, même sans personne d'archivé : une bascule qui
           n'apparaît qu'une fois la fonctionnalité utilisée ne se découvre
           jamais. Les archives vides le disent d'elles-mêmes. */
        '<div class="segbar">' +
          '<button class="seg' + (vueArchives ? "" : " est-choisie") +
            '" data-vue="equipe">Équipe</button>' +
          '<button class="seg' + (vueArchives ? " est-choisie" : "") +
            '" data-vue="archives">Archives' +
            (nArch ? "<span>" + nArch + "</span>" : "") + "</button>" +
        "</div>" +
        '<input class="saisie" id="e-cherche" placeholder="' +
          (vueArchives ? "Chercher dans les archives…" : "Chercher un employé…") +
          '" value="' + U.esc(filtre) + '">' +
        (vueArchives ? indexAlpha(base, f) : "") +
        (peutEditer && !vueArchives
          ? '<div class="rang" style="gap:var(--e-2)">' +
              U.bouton("Recruter", { variante: "principal", taille: "sm", icone: "plus",
                                     action: "add" }) +
              U.bouton("", { icone: ranger ? "check" : "grille",
                             variante: ranger ? "doux" : "fantome", taille: "sm",
                             titre: "Réorganiser la liste", action: "trier" }) +
            "</div>"
          : "") +
        /* Tout le monde n'est pas parti depuis que le site existe : il faut
           pouvoir écrire une fiche d'archive directement. */
        (peutEditer && vueArchives
          ? U.bouton("Ajouter aux archives", { variante: "principal", taille: "sm",
                                               icone: "plus", bloc: true, action: "archadd" })
          : "") +
        (ranger
          ? '<p class="champ__aide">' + (filtre
              ? "Vide la recherche pour réorganiser."
              : "Glisse une ligne où tu veux, ou sers-toi des flèches.") + "</p>"
          : "") +
      "</div>" +

      '<div class="duo__corps">' +
        (l.length
          ? l.map((u, p) => ligne(u, trie, p, l.length)).join("")
          : '<p class="champ__aide" style="padding:var(--e-3)">' +
            (vueArchives && !f && !tranche
              ? "Personne n'a encore quitté l'atelier. Les fiches des partants " +
                "arriveront ici, avec toute leur histoire."
              : "Personne ne correspond.") + "</p>") +
      "</div>" +

      '<div class="duo__pied">' +
        "<span style=\"flex:1\">" + l.length + " affiché" + (l.length > 1 ? "s" : "") + "</span>" +
        (peutEditer && nm
          ? U.bouton(nm + " masqué" + (nm > 1 ? "s" : ""),
              { variante: voirMasques ? "doux" : "fantome", taille: "sm",
                icone: voirMasques ? "check" : "boite", action: "masques" })
          : "") +
      "</div>";

    const corps = z.querySelector(".duo__corps");
    if (corps && defile) corps.scrollTop = defile;

    brancherListe(z);
  }

  /**
   * Une ligne de la liste.
   * @param {object} u    l'employé
   * @param {boolean} trie  on est en train de réorganiser
   * @param {number} p    son rang DANS CE QUI EST AFFICHÉ, pas dans le fichier
   * @param {number} n    le nombre de lignes affichées
   */
  function ligne(u, trie, p, n) {
    const r = grade(u);
    const on = MNDuty.isOn(u.id);
    const c = congeDuJour(u.id);

    return '<div class="duo__item eq-item' + (u.id === sel ? " is-actif" : "") +
      (u.active ? "" : " est-eteint") + '" data-u="' + U.esc(u.id) + '"' +
      (trie ? ' draggable="true"' : "") +
      ' role="button" tabindex="0">' +
      (trie
        ? '<span class="eq-ordre">' +
            '<button data-mv="haut" data-u2="' + U.esc(u.id) + '"' +
              (p === 0 ? " disabled" : "") + ' aria-label="Monter">▲</button>' +
            '<button data-mv="bas" data-u2="' + U.esc(u.id) + '"' +
              (p === n - 1 ? " disabled" : "") +
              ' aria-label="Descendre">▼</button>' +
          "</span>"
        : "") +
      '<span class="avatar" style="background:' + U.esc(r.color) + '">' +
        vignette(u) + "</span>" +
      '<span class="duo__txt"><b class="tronque">' + U.esc(u.pseudo) + "</b>" +
        /* En archives, le grade importe moins que la raison du départ :
           c'est ce qu'on vient vérifier. */
        (MNStore.estArchive(u)
          ? '<span class="tronque">' +
            U.esc(MNStore.motifDepart(u.depart.motif).court + " · " + jourCourt(u.depart.le)) +
            "</span>"
          : '<span class="tronque" style="color:' + U.esc(r.color) + '">' +
            U.esc(r.name) +
            (aUnHomonyme(u) ? " · entré le " + U.esc(jourCourt(u.hiredAt)) : "") +
            "</span>") +
      "</span>" +
      (MNStore.estMasqueIci(u) ? '<span class="duo__marque" title="Masqué de ce garage">' +
        U.icone("boite") + "</span>" : "") +
      /* Un dossier chargé se voit depuis la liste : chercher fiche par fiche
         qui a été averti n'aurait aucun sens. */
      (function () {
        if (!voitAvert(u)) return "";
        const b = MNStore.avertBilan(u);
        if (!b.actifs) return "";
        const g = MNStore.graviteDe(b.pire);
        return '<span class="eq-av" style="--grav:' + U.esc(g.couleur) + '" title="' +
          U.esc(b.actifs + " avertissement" + (b.actifs > 1 ? "s" : "") + " en cours") +
          '">' + b.actifs + "</span>";
      })() +
      /* Une seule pastille pour deux états qui s'excluent : vert en service,
         rouge en congés. */
      (on
        ? '<span class="eq-point" title="En service"></span>'
        : c
          ? '<span class="eq-point eq-point--conge" title="' +
            U.esc("En congés jusqu'au " + jourCourt(c.to)) + '"></span>'
          : "") +
    "</div>";
  }

  /* ---- Réorganiser ------------------------------------------------------------
     Deux façons de faire : les flèches, et le glissement. Les deux passent
     par `placer`, qui raisonne sur l'ordre AFFICHÉ.

     C'est tout l'enjeu : le fichier contient aussi l'autre garage, les
     masqués et les archives. Se décaler d'un cran dedans, c'est souvent
     sauter par-dessus une fiche que personne ne voit — et ne rien déplacer à
     l'écran. On s'ancre donc sur un voisin visible, et les invisibles restent
     exactement où elles sont. */

  /**
   * Met quelqu'un à une nouvelle place dans la liste affichée.
   * @param {string} uid  qui l'on déplace
   * @param {number} vers sa place voulue, comptée **sans lui** (0 = en tête)
   */
  function placer(uid, vers) {
    const vus = visibles();
    const p = vus.findIndex(x => x.id === uid);
    if (p === -1) return;

    const reste = vus.filter(x => x.id !== uid);
    const n = Math.max(0, Math.min(reste.length, vers));
    if (n === p) return;                       // il est déjà là

    const tous = brouillon.users;
    const moi = tous.splice(tous.indexOf(vus[p]), 1)[0];

    /* Devant la ligne qui occupera cette place — ou derrière la dernière,
       s'il n'y a plus personne devant. */
    const apres = reste[n];
    if (apres) {
      tous.splice(tous.indexOf(apres), 0, moi);
    } else {
      const dernier = reste[reste.length - 1];
      tous.splice(dernier ? tous.indexOf(dernier) + 1 : tous.length, 0, moi);
    }

    brouillon = MNStore.saveDraft(brouillon);
    V2Shell.brouillon(dessiner);
    liste();
  }

  /**
   * Le glisser-déposer de la liste.
   *
   * Les flèches restent : au doigt, le glissement du navigateur n'existe pas,
   * et au clavier non plus.
   */
  function brancherGlisser(z) {
    const lignes = z.querySelectorAll('.eq-item[draggable="true"]');
    if (!lignes.length) return;

    let pris = null;
    const nettoyer = () => z.querySelectorAll(".eq-item").forEach(x =>
      x.classList.remove("est-pris", "est-cible-haut", "est-cible-bas"));

    /* La moitié du haut veut dire « avant cette ligne », celle du bas
       « après » : c'est ce que le trait annonce. */
    const versLeHaut = (el, e) => {
      const r = el.getBoundingClientRect();
      return (e.clientY - r.top) < r.height / 2;
    };

    lignes.forEach(el => {
      el.addEventListener("dragstart", e => {
        pris = el.dataset.u;
        el.classList.add("est-pris");
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "move";
          /* Firefox refuse de démarrer un glissement sans donnée attachée. */
          try { e.dataTransfer.setData("text/plain", pris); } catch (_) { /* rien */ }
        }
      });

      el.addEventListener("dragend", () => { pris = null; nettoyer(); });

      el.addEventListener("dragover", e => {
        if (!pris || el.dataset.u === pris) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        const haut = versLeHaut(el, e);
        el.classList.toggle("est-cible-haut", haut);
        el.classList.toggle("est-cible-bas", !haut);
      });

      el.addEventListener("dragleave", () =>
        el.classList.remove("est-cible-haut", "est-cible-bas"));

      el.addEventListener("drop", e => {
        e.preventDefault(); e.stopPropagation();
        const qui = pris;
        nettoyer(); pris = null;
        if (!qui || el.dataset.u === qui) return;

        const vus = visibles();
        const p = vus.findIndex(x => x.id === qui);
        const q = vus.findIndex(x => x.id === el.dataset.u);
        if (p === -1 || q === -1) return;

        /* La place visée se compte SANS la ligne qu'on déplace : la retirer
           décale d'un cran tout ce qui la suivait. */
        let vers = q > p ? q - 1 : q;
        if (!versLeHaut(el, e)) vers += 1;
        placer(qui, vers);
      });
    });
  }

  function brancherListe(z) {
    const ch = z.querySelector("#e-cherche");
    ch.addEventListener("input", () => {
      filtre = ch.value;
      const p = ch.selectionStart;
      liste();
      const n = $("#e-cherche");
      n.focus(); n.setSelectionRange(p, p);
    });

    z.querySelectorAll("[data-vue]").forEach(b => b.addEventListener("click", () => {
      const veut = b.dataset.vue === "archives";
      if (veut === vueArchives) return;
      vueArchives = veut;
      /* On repart d'une liste propre : la recherche et la tranche d'une vue
         n'ont pas de sens dans l'autre. */
      filtre = ""; tranche = null; ranger = false;
      const p = visibles()[0];
      sel = p ? p.id : null;
      dessiner();
    }));

    z.querySelectorAll("[data-tr]").forEach(b => b.addEventListener("click", () => {
      if (b.disabled) return;
      tranche = b.dataset.tr ? TRANCHES.find(x => x.id === b.dataset.tr) : null;
      const l = visibles().filter(u => dansTranche(u, tranche));
      /* La fiche affichée doit rester dans ce qu'on regarde. */
      if (!l.some(u => u.id === sel)) sel = l.length ? l[0].id : null;
      dessiner();
    }));

    const t = z.querySelector('[data-a="trier"]');
    if (t) t.addEventListener("click", () => {
      ranger = !ranger;
      liste();
      U.toast(ranger
        ? "Réorganisation : glisse les lignes, ou utilise les flèches"
        : "Réorganisation terminée", "info");
    });

    z.querySelectorAll("[data-mv]").forEach(b => b.addEventListener("click", e => {
      e.stopPropagation();
      if (b.disabled) return;
      const vus = visibles();
      const p = vus.findIndex(x => x.id === b.dataset.u2);
      if (p === -1) return;
      placer(b.dataset.u2, p + (b.dataset.mv === "haut" ? -1 : 1));
    }));

    brancherGlisser(z);

    const m = z.querySelector('[data-a="masques"]');
    if (m) m.addEventListener("click", () => {
      voirMasques = !voirMasques;
      /* En les recachant, on ne laisse pas la fiche sur quelqu'un d'invisible. */
      if (!voirMasques) {
        const u = employe(sel);
        if (u && MNStore.estMasqueIci(u)) { const v = visibles()[0]; sel = v ? v.id : null; }
      }
      liste(); fiche();
    });

    const a = z.querySelector('[data-a="add"]');
    if (a) a.addEventListener("click", recruter);

    const arch = z.querySelector('[data-a="archadd"]');
    if (arch) arch.addEventListener("click", ajouterAuxArchives);

    z.querySelectorAll("[data-u]").forEach(b => {
      /* Choisir quelqu'un ne change qu'une chose dans la liste : qui est
         surligné. Tout refaire pour ça la ferait sursauter sous le doigt. */
      const choisir = () => {
        if (b.dataset.u === sel) return;
        sel = b.dataset.u;
        z.querySelectorAll(".duo__item.is-actif")
          .forEach(x => x.classList.remove("is-actif"));
        b.classList.add("is-actif");
        fiche();
      };
      b.addEventListener("click", choisir);
      b.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choisir(); }
      });
    });
  }

  /* ---- Fiche ---------------------------------------------------------------------- */

  function fiche() {
    const z = $("#e-fiche");
    const u = employe(sel);
    if (!u) {
      z.innerHTML = U.vide({ icone: "equipe", titre: "Aucun employé sélectionné",
                             texte: "Choisis quelqu'un dans la liste." });
      return;
    }

    const r = grade(u);
    const on = MNDuty.isOn(u.id);
    const carriere = (u.history || []).slice().reverse();
    const parti = MNStore.estArchive(u) ? u.depart.le : null;
    const anc = anciennete(u.hiredAt, parti);

    /* « Actuel » se pose sur la ligne du grade réellement porté, pas
       forcément la plus récente : une promotion peut être enregistrée après
       coup avec une date antérieure. */
    const deux = deuxGarages(u);
    let iActuel = carriere.findIndex(h => h.roleId === r.id &&
      (!deux || !h.atelier || h.atelier === ici()));
    if (iActuel === -1) iActuel = 0;

    z.innerHTML =
      '<div class="eq-tete" style="--grade:' + U.esc(r.color) + '">' +
        '<div class="eq-tete__av' + (u.photo ? " is-grandissable" : "") +
          '" style="background:' + U.esc(r.color) + '"' +
          (u.photo
            ? ' id="c-photo" role="button" tabindex="0" title="Voir la photo en grand"'
            : "") + ">" + vignette(u) + "</div>" +
        '<div class="eq-tete__id">' +
          "<h2>" + U.esc(u.pseudo) + "</h2>" +
          '<div class="rang">' +
            '<span class="eq-grade">' + (r.icon ? mnIcon(r.icon) : "") +
              U.esc(r.name) + "</span>" +
            (on ? U.etiquette("en service", "succes") : "") +
            (MNDuty.enConge(u.id) ? U.etiquette("en congés" + retour(u.id), "erreur") : "") +
            (MNStore.estArchive(u) ? U.etiquette("archivé", "erreur") : "") +
            (u.active || MNStore.estArchive(u) ? "" : U.etiquette("désactivé")) +
            (MNStore.estMasqueIci(u) ? U.etiquette("masqué ici", "alerte") : "") +
            /* Se voir sans ouvrir l'éditeur : sinon on cherche pourquoi
               quelqu'un manque au récapitulatif du dimanche. */
            (u.sansMinimum && !MNStore.estMasqueIci(u) ? U.etiquette("sans minimum") : "") +
            (!u.sansMinimum && u.minimum !== null && u.minimum !== undefined &&
             u.minimum !== MNStore.minimumDe(ici())
              ? U.etiquette(u.minimum + " h/sem.") : "") +
            /* Le groupe, en rouge s'il est sur la blacklist : c'est ce qu'on
               veut voir sans ouvrir chaque fiche. */
            (u.groupe
              ? U.etiquette(u.groupe, MNStore.blacklistDuGroupe(u.groupe, ici())
                  .some(x => !MNStore.leveeIci(x, ici())) ? "erreur" : "info")
              : "") +
            /* Utile surtout pour ceux des deux garages : on doit voir d'un
               coup d'œil qu'on les retrouvera aussi de l'autre côté. */
            (MNStore.ateliersDe(u).length > 1 ? U.etiquette("Nord + Sud", "info") : "") +
            (aUnHomonyme(u) ? U.etiquette("homonyme") : "") +
            (u.pin ? U.etiquette("code d'accès") : "") +
          "</div>" +
        "</div>" +
        /* Une fiche archivée garde ce qui s'est passé — carrière, heures,
           avertissements — mais ce qu'on a écrit dessus reste corrigible : un
           nom mal orthographié l'est toujours, et un motif de départ choisi
           trop vite aussi. */
        (MNStore.estArchive(u)
          ? (peutEditer
              ? '<div class="rang">' +
                  U.bouton("Réintégrer",
                    { variante: "principal", icone: "rafraichir", action: "retour" }) +
                  U.bouton("Modifier la fiche",
                    { variante: "fantome", icone: "crayon", action: "edit" }) +
                  U.bouton("Corriger le départ",
                    { variante: "fantome", icone: "sortie", action: "majdepart" }) +
                "</div>"
              : "")
          : (peutEditer || (peutAvertir && u.id !== moi.uid)
            ? '<div class="rang">' +
                (peutEditer
                  ? U.bouton("Changer de grade", { variante: "principal", icone: "etoile",
                                                   action: "grade" }) +
                    U.bouton("Modifier la fiche", { variante: "fantome", icone: "crayon",
                                                    action: "edit" })
                  : "") +
                (peutAvertir && u.id !== moi.uid
                  ? U.bouton("Avertir", { variante: "fantome", icone: "alerte", action: "warn" })
                  : "") +
                (peutEditer && u.id !== moi.uid
                  ? U.bouton("Archiver", { variante: "fantome", icone: "sortie",
                                           action: "partir" })
                  : "") +
              "</div>"
            : "")) +
      "</div>" +

      '<div class="eq-corps">' +
        /* Le départ passe avant tout le reste : c'est la première chose à
           savoir en ouvrant la fiche de quelqu'un qui n'est plus là. */
        (MNStore.estArchive(u) ? bandeauDepart(u) : "") +
        '<div class="grille grille--sm">' +
          U.tuile({ label: parti ? "Ancienneté au départ" : "Ancienneté",
                    valeur: anc.texte, pied: anc.sous, icone: "calendrier" }) +
          tuileVive("Service — semaine",
            MNDuty.dur(MNDuty.secondsFor(u.id, MNDuty.weekStart())), "semaine", on) +
          tuileVive("Service — total", MNDuty.dur(MNDuty.secondsFor(u.id)), "total", on) +
          U.tuile({ label: "Formations", valeur: String((u.trainings || []).length),
                    icone: "etoile",
                    pied: (u.trainings || []).length
                      ? u.trainings.slice(0, 2).join(", ") : "aucune" }) +
          tuileConges(u, parti) +
          (voitAvert(u) ? tuileAvert(u) : "") +
        "</div>" +

        section("Carrière", carriere.length,
          carriere.length
            ? '<ol class="frise">' + carriere.map((h, i) => {
                const hr = brouillon.roles.find(x => x.id === h.roleId);
                return '<li class="frise__pas' + (i === iActuel ? " est-actuel" : "") +
                  '" style="--grade:' + U.esc(hr ? hr.color : "#6a6280") + '">' +
                  '<span class="frise__point"></span>' +
                  '<div><b>' + U.esc(h.roleName || h.roleId) + "</b>" +
                    (i === iActuel ? " " + U.etiquette("actuel", "action") : "") +
                    '<div class="frise__quand">' + U.esc(dateheure(h.at)) +
                      /* Pour quelqu'un des deux garages, chaque ligne dit
                         où elle vaut. */
                      (deux && h.atelier ? " · " + U.esc(MNStore.nomAtelier(h.atelier)) : "") +
                      (h.by ? " · par " + U.esc(h.by) : "") +
                      (h.note ? " · " + U.esc(h.note) : "") + "</div>" +
                  "</div></li>";
              }).join("") + "</ol>"
            : '<p class="champ__aide">Aucun changement de grade enregistré.</p>') +

        section("Formations", (u.trainings || []).length,
          (u.trainings || []).length
            ? '<div class="rang">' + u.trainings.map(t =>
                U.etiquette(t)).join("") + "</div>"
            : '<p class="champ__aide">Aucune formation enregistrée.</p>') +

        blocGroupe(u) +

        blocConges(u) +

        (voitAvert(u) ? blocAvert(u) : "") +

        historique(u, on) +

        (u.note && voitNotes
          ? section("Note interne", 0,
              '<p class="champ__aide" style="white-space:pre-wrap">' + U.esc(u.note) + "</p>")
          : "") +
      "</div>";

    const ph = z.querySelector("#c-photo");
    if (ph) {
      const ouvrir = () => U.modale({
        titre: u.pseudo,
        corps: '<div class="av-grand"><img src="' + U.esc(MNStore.photoUrl(u)) +
          '" alt="' + U.esc(u.pseudo) + '"></div>'
      });
      ph.addEventListener("click", ouvrir);
      /* Au clavier aussi : c'est un bouton, il doit se comporter comme tel. */
      ph.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ouvrir(); }
      });
    }

    const g = z.querySelector('[data-a="grade"]');
    if (g) g.addEventListener("click", () => promouvoir(u));
    const e = z.querySelector('[data-a="edit"]');
    if (e) e.addEventListener("click", () => modifier(u));
    const dep = z.querySelector('[data-a="partir"]');
    if (dep) dep.addEventListener("click", () => archiver(u));
    const maj = z.querySelector('[data-a="majdepart"]');
    if (maj) maj.addEventListener("click", () => archiver(u, true));
    const ret = z.querySelector('[data-a="retour"]');
    if (ret) ret.addEventListener("click", () => reintegrer(u));

    /* Deux entrées vers la même fenêtre : le bouton de l'entête, et celui du
       bloc — on avertit rarement, mais quand on le fait on est déjà en bas de
       la fiche à relire les précédents. */
    ["warn", "warn2"].forEach(a => {
      const b = z.querySelector('[data-a="' + a + '"]');
      if (b) b.addEventListener("click", () => avertir(u));
    });

    z.querySelectorAll('[data-a^="lever|"], [data-a^="retirer|"], [data-a^="modifier|"]')
      .forEach(b => b.addEventListener("click", () => {
        const coupe = b.dataset.a.indexOf("|");
        const action = b.dataset.a.slice(0, coupe), id = b.dataset.a.slice(coupe + 1);
        if (action === "lever") leverAvert(u, id);
        else if (action === "modifier") {
          const a = (u.avertissements || []).find(x => x.id === id);
          if (a) avertir(u, a);
        } else retirerAvert(u, id);
      }));
  }

  /* ---- Congés -----------------------------------------------------------------
     La page Service montre les congés de tout le monde, à plat. Sur une fiche
     la question est autre : combien cette personne en a pris, et quand.

     Une période est rattachée à son année de début, une seule fois — ainsi la
     somme des années fait exactement le total. (Le filtre de la page Service
     montre, lui, une période à cheval dans les deux années : filtrer n'est pas
     compter.) */

  /** « du 10 au 20 août » — l'année est portée par le groupe, sauf à cheval. */
  function periodeCourte(c) {
    const memeAn = String(c.from).slice(0, 4) === String(c.to).slice(0, 4);
    const jour = (j, avecAn) => {
      const d = new Date(String(j) + "T12:00:00");
      if (isNaN(d)) return String(j);
      const o = { day: "numeric", month: "long" };
      if (avecAn) o.year = "numeric";
      return d.toLocaleDateString("fr-FR", o);
    };
    return "du " + jour(c.from, !memeAn) + " au " + jour(c.to, !memeAn);
  }

  const etatConge = c => {
    const j = MNDuty.jourLocal();
    return c.to < j ? "passe" : c.from <= j ? "encours" : "avenir";
  };

  /** Le total de l'année en cours — ou celui de toute la carrière, pour un parti. */
  function tuileConges(u, parti) {
    const tous = MNDuty.congesOf(u.id, true);
    const an = String(new Date().getFullYear());
    const l = parti ? tous : tous.filter(c => String(c.from).slice(0, 4) === an);
    const jours = l.reduce((n, c) => n + MNDuty.nbJours(c.from, c.to), 0);
    return U.tuile({
      label: parti ? "Congés — total" : "Congés — " + an,
      valeur: jours + " j", icone: "calendrier",
      pied: l.length ? l.length + " période" + (l.length > 1 ? "s" : "") : "aucun"
    });
  }

  function blocConges(u) {
    const tous = MNDuty.congesOf(u.id, true).slice()
      .sort((a, b) => b.from.localeCompare(a.from));

    if (!tous.length) {
      return section("Congés", 0, '<p class="champ__aide">Aucun congé posé.</p>');
    }

    const annees = [];
    tous.forEach(c => {
      const an = String(c.from).slice(0, 4);
      let g = annees.find(x => x.an === an);
      if (!g) { g = { an: an, jours: 0, periodes: [] }; annees.push(g); }
      g.periodes.push(c);
      g.jours += MNDuty.nbJours(c.from, c.to);
    });

    const anCourante = String(new Date().getFullYear());
    const jours = tous.reduce((n, c) => n + MNDuty.nbJours(c.from, c.to), 0);

    /* L'année en cours est dépliée, les précédentes repliées : on ne veut pas
       dérouler cinq ans de congés pour lire la fiche de quelqu'un. */
    return section("Congés", tous.length,
      annees.map(g =>
        "<details class=\"eq-sem\"" + (g.an === anCourante ? " open" : "") + ">" +
          '<summary class="eq-sem__tete">' +
            '<span class="eq-sem__nom">' + U.esc(g.an) +
              (g.an === anCourante ? " " + U.etiquette("en cours", "succes") : "") + "</span>" +
            '<span class="eq-sem__meta">' + g.periodes.length + " période" +
              (g.periodes.length > 1 ? "s" : "") + "</span>" +
            '<b class="nombre">' + g.jours + " j</b>" +
          "</summary>" +
          '<div class="eq-sem__corps">' +
            g.periodes.map(c => {
              const e = etatConge(c);
              return '<div class="eq-jour eq-jour--conge' +
                (e === "passe" ? " est-eteint" : "") + '">' +
                '<span class="eq-jour__date">' + U.esc(periodeCourte(c)) + "</span>" +
                '<span class="eq-jour__creneaux">' +
                  U.etiquette(e === "encours" ? "en cours" : e === "avenir" ? "à venir" : "passés",
                    e === "encours" ? "succes" : "") +
                  (c.note ? '<span class="eq-creneau">' + U.esc(c.note) + "</span>" : "") +
                "</span>" +
                '<span class="eq-jour__tot nombre">' +
                  MNDuty.nbJours(c.from, c.to) + " j</span>" +
              "</div>";
            }).join("") +
            '<div class="eq-sem__moy"><span>' + g.periodes.length + " période" +
              (g.periodes.length > 1 ? "s" : "") + " en " + U.esc(g.an) + "</span>" +
              '<b class="nombre">' + g.jours + " j</b></div>" +
          "</div>" +
        "</details>").join("") +
      '<p class="champ__aide" style="margin-top:var(--e-2)">' + tous.length + " période" +
        (tous.length > 1 ? "s" : "") + " · <b>" + jours + " jour" + (jours > 1 ? "s" : "") +
        "</b> au total.</p>");
  }

  /**
   * Le groupe de la personne, et ce que la blacklist en dit.
   *
   * C'est le point du rapprochement : une inscription vise un groupe, la
   * fiche dit lequel, et on n'a plus à se souvenir de qui traîne avec qui.
   * Une inscription levée est nommée aussi, mais sans alarme — elle a existé.
   */
  function blocGroupe(u) {
    if (!u.groupe) return "";
    const inscrits = MNStore.blacklistDuGroupe(u.groupe, ici());
    const actives = inscrits.filter(x => !MNStore.leveeIci(x, ici()));
    const autres = MNStore.membresDuGroupe(u.groupe, ici()).filter(x => x.id !== u.id);

    return section("Groupe", 0,
      "<p><b>" + U.esc(u.groupe) + "</b>" +
        (autres.length
          ? ' <span class="champ__aide">— aussi ' +
            autres.map(x => U.esc(x.pseudo)).join(", ") + "</span>"
          : "") + "</p>" +
      (actives.length
        ? U.alerte({ ton: "erreur", titre: "Ce groupe est sur la blacklist",
            texte: actives.map(x => U.esc(x.raison || "sans raison écrite")).join(" — ") })
        : inscrits.length
          ? U.alerte({ ton: "alerte",
              texte: "Ce groupe a été sur la blacklist, l'inscription est levée." })
          : "") +
      '<p class="champ__aide"><a href="blacklist.html">Voir la blacklist</a></p>');
  }

  /**
   * Ce qu'on met dans le carré d'une fiche : la photo si elle existe, les
   * initiales sinon. Le carré ne change pas de taille — une photo ne doit pas
   * faire enfler la fiche, elle remplit la place déjà prévue.
   */
  function vignette(u) {
    const src = MNStore.photoUrl(u);
    if (!src) return U.esc(U.initiales(u.pseudo));
    /* Une photo détourée laisse voir le cadre autour du sujet : on rogne son
       vide, dès que ses pixels sont lisibles. */
    MNImagier.serrer(src);
    return '<img class="av-photo" src="' + U.esc(src) +
      '" alt="" loading="lazy" decoding="async">';
  }

  const section = (titre, n, corps) =>
    '<section class="eq-bloc"><h3>' + U.esc(titre) +
      (n ? '<span class="eq-bloc__n">' + n + "</span>" : "") + "</h3>" + corps + "</section>";

  /** Une tuile dont le chiffre bouge tant que la personne est en service. */
  const tuileVive = (label, valeur, cle, vif) =>
    '<div class="tuile' + (vif ? " tuile--succes" : "") + '">' +
      '<span class="tuile__label">' + U.icone("horloge") + U.esc(label) + "</span>" +
      '<span class="tuile__val" data-vif="' + cle + '">' + U.esc(valeur) + "</span>" +
      (vif ? '<span class="tuile__pied">en cours</span>' : "") +
    "</div>";

  const hhmm = d => new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const dateheure = d => {
    const x = new Date(d);
    return isNaN(x) ? "—" : x.toLocaleString("fr-FR",
      { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  };

  /* ---- Historique de service --------------------------------------------------
     Regroupé par semaine puis par jour : une ligne par journée avec ses
     créneaux et son total, plutôt qu'une longue liste plate.

     Les semaines s'accumulent sans fin — un an de service en fait cinquante-
     deux, et la fiche descendrait indéfiniment. On les range donc par année et
     par mois : replié, chaque niveau tient sur une ligne, et l'on descend
     jusqu'au jour cherché sans jamais dérouler le reste. Un résumé en tête
     donne la vue longue sans rien ouvrir du tout. */

  function historique(u, on) {
    /* Tout ce que le tableau partagé garde : c'est lui qui borne l'histoire,
       plus l'affichage. */
    const log = MNDuty.logOf(u.id);

    /* Le compteur doit rester joignable pour être rafraîchi chaque seconde :
       on écrit l'encart plutôt que de passer par `alerte()`. */
    const depuis = on ? MNDuty.entryOf(u.id).since : "";
    const enTete = on
      ? '<div class="alerte alerte--succes" style="margin-bottom:var(--e-3)">' +
          U.icone("check") +
          "<div><b>En service actuellement</b>" +
          "<p>Depuis " + U.esc(hhmm(depuis)) + " — " +
            '<b class="nombre" data-depuis="' + U.esc(depuis) + '">' +
            U.esc(MNDuty.sinceDur(depuis)) + "</b>.</p></div>" +
        "</div>"
      : "";

    if (!log.length) {
      return section("Historique de service", 0, enTete +
        '<p class="champ__aide">Aucun service terminé enregistré' +
        (MNDuty.canShare() ? "" : " (le tableau partagé n'est pas accessible depuis cet appareil)") +
        ".</p>");
    }

    const semaines = [];
    const cette = MNDuty.weekStart();

    log.forEach(e => {
      const d = new Date(e.in);
      const lundi = new Date(d);
      lundi.setHours(0, 0, 0, 0);
      lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7));
      const cs = lundi.getTime(), cj = d.toDateString();

      let s = semaines.find(x => x.cle === cs);
      if (!s) {
        s = { cle: cs, secondes: 0, services: 0, jours: [], nom: nomSemaine(lundi) };
        semaines.push(s);
      }
      s.secondes += e.seconds;
      s.services++;

      let j = s.jours.find(x => x.cle === cj);
      if (!j) {
        j = { cle: cj, a: new Date(d).setHours(0, 0, 0, 0), secondes: 0, creneaux: [],
              force: false,
              nom: d.toLocaleDateString("fr-FR",
                { weekday: "long", day: "2-digit", month: "2-digit" }) };
        s.jours.push(j);
      }
      j.secondes += e.seconds;
      j.creneaux.push({ a: d.getTime(), txt: hhmm(e.in) + "–" + hhmm(e.out) });
      if (e.forced) j.force = true;
    });

    /* Le journal arrive du plus récent au plus ancien : c'est ce qu'il faut
       pour lister les semaines, mais à l'intérieur d'une semaine on lit une
       journée dans le sens où elle s'est déroulée. */
    semaines.forEach(s => {
      s.jours.sort((a, b) => a.a - b.a);
      s.jours.forEach(j => j.creneaux.sort((a, b) => a.a - b.a));
    });

    const total = semaines.reduce((n, s) => n + s.secondes, 0);

    /* Semaines → mois → années. Une semaine à cheval sur deux mois est classée
       au mois de son lundi : chaque service ne compte ainsi qu'une fois, et le
       total d'un mois est bien la somme de ce qu'il montre. */
    const annees = [];
    semaines.forEach(s => {
      const d = new Date(s.cle);
      const an = d.getFullYear(), mo = d.getMonth();

      let A = annees.find(x => x.an === an);
      if (!A) { A = { an, secondes: 0, services: 0, semaines: 0, mois: [] }; annees.push(A); }
      A.secondes += s.secondes; A.services += s.services; A.semaines++;

      let M = A.mois.find(x => x.mo === mo);
      if (!M) {
        M = { mo, secondes: 0, services: 0, semaines: [],
              nom: d.toLocaleDateString("fr-FR", { month: "long" }) };
        A.mois.push(M);
      }
      M.secondes += s.secondes; M.services += s.services; M.semaines.push(s);
    });

    /* Du plus récent au plus ancien, à tous les étages : c'est dans ce sens
       qu'on cherche. Le journal arrive déjà ainsi, mais une entrée corrigée à
       la main peut le désordonner. */
    annees.sort((a, b) => b.an - a.an);
    annees.forEach(A => {
      A.mois.sort((a, b) => b.mo - a.mo);
      A.mois.forEach(M => M.semaines.sort((a, b) => b.cle - a.cle));
    });

    const resume =
      '<div class="eq-histo__tot">' +
        "<span>" + semaines.length + " semaine" + (semaines.length > 1 ? "s" : "") +
          " · " + log.length + " service" + (log.length > 1 ? "s" : "") + "</span>" +
        '<b class="nombre">' + U.esc(MNDuty.dur(total, true)) + "</b>" +
      "</div>";

    /* Ouverts d'avance : l'année et le mois les plus récents, pour tomber
       directement sur ce qu'on vient de faire. Plus bas, la semaine en cours —
       ou la dernière, s'il n'y a rien eu cette semaine. */
    const premiere = semaines[0];

    const pluriel = (n, mot) => n + " " + mot + (n > 1 ? "s" : "");

    const rendreSemaine = s =>
        "<details class=\"eq-sem\"" +
          (s.cle === cette || s === premiere ? " open" : "") + ">" +
          '<summary class="eq-sem__tete">' +
            '<span class="eq-sem__nom">' + U.esc(s.nom) +
              (s.cle === cette ? " " + U.etiquette("en cours", "succes") : "") + "</span>" +
            '<span class="eq-sem__meta">' + s.jours.length + " j · " + s.services +
              " service" + (s.services > 1 ? "s" : "") + "</span>" +
            '<b class="nombre">' + U.esc(MNDuty.dur(s.secondes, true)) + "</b>" +
          "</summary>" +
          '<div class="eq-sem__corps">' +
            s.jours.map(j =>
              '<div class="eq-jour">' +
                '<span class="eq-jour__date">' + U.esc(j.nom) + "</span>" +
                '<span class="eq-jour__creneaux">' + j.creneaux.map(c =>
                  '<span class="eq-creneau nombre">' + U.esc(c.txt) + "</span>").join("") +
                  (j.force ? U.etiquette("clôturé par un gérant") : "") +
                "</span>" +
                '<span class="eq-jour__tot nombre">' + U.esc(MNDuty.dur(j.secondes)) + "</span>" +
              "</div>").join("") +
            '<div class="eq-sem__moy"><span>Moyenne par jour travaillé</span>' +
              '<b class="nombre">' +
                U.esc(MNDuty.dur(Math.round(s.secondes / s.jours.length))) + "</b></div>" +
          "</div>" +
        "</details>";

    const rendreMois = (M, premierDeLAnnee, anneeCourante) =>
      '<details class="eq-mois"' + (premierDeLAnnee && anneeCourante ? " open" : "") + ">" +
        '<summary class="eq-mois__tete">' +
          '<span class="eq-mois__nom">' + U.esc(M.nom) + "</span>" +
          '<span class="eq-meta">' + pluriel(M.semaines.length, "semaine") + " · " +
            pluriel(M.services, "service") + "</span>" +
          '<b class="nombre">' + U.esc(MNDuty.dur(M.secondes, true)) + "</b>" +
        "</summary>" +
        '<div class="eq-mois__corps">' + M.semaines.map(rendreSemaine).join("") + "</div>" +
      "</details>";

    return '<div id="e-histo">' + section("Historique de service", log.length, enTete + resume +
      annees.map((A, i) =>
        '<details class="eq-an"' + (i === 0 ? " open" : "") + ">" +
          '<summary class="eq-an__tete">' +
            '<span class="eq-an__nom">' + A.an + "</span>" +
            '<span class="eq-meta">' + pluriel(A.semaines, "semaine") + " · " +
              pluriel(A.services, "service") + "</span>" +
            '<b class="nombre">' + U.esc(MNDuty.dur(A.secondes, true)) + "</b>" +
          "</summary>" +
          '<div class="eq-an__corps">' +
            A.mois.map((M, j) => rendreMois(M, j === 0, i === 0)).join("") +
          "</div>" +
        "</details>").join("")) + "</div>";
  }

  /** « Semaine du 3 au 9 août 2026 », sans répéter ce qui se devine. */
  function nomSemaine(lundi) {
    const dim = new Date(lundi);
    dim.setDate(dim.getDate() + 6);
    const memeMois = lundi.getMonth() === dim.getMonth();
    const memeAn = lundi.getFullYear() === dim.getFullYear();
    const a = lundi.toLocaleDateString("fr-FR",
      memeMois && memeAn ? { day: "numeric" } : { day: "numeric", month: "long" });
    const b = dim.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
    return "Semaine du " + a + " au " + b;
  }

  /**
   * Ancienneté en années / mois / jours, en tenant compte de la longueur
   * réelle de chaque mois — pas d'approximation à 30,44 jours.
   */
  function anciennete(depuis, jusqua) {
    if (!depuis) return { texte: "—", sous: "" };
    const d = new Date(depuis + "T00:00:00");
    if (isNaN(d)) return { texte: "—", sous: "" };

    /* Pour quelqu'un qui est parti, on s'arrête à son départ : sans ça son
       ancienneté continuerait de grandir des années après. */
    const auj = jusqua ? new Date(jusqua + "T00:00:00") : new Date();
    auj.setHours(0, 0, 0, 0);
    if (isNaN(auj)) return { texte: "—", sous: "" };
    if (d > auj) return { texte: "à venir", sous: "" };

    let ans = auj.getFullYear() - d.getFullYear();
    let mois = auj.getMonth() - d.getMonth();
    let jours = auj.getDate() - d.getDate();

    if (jours < 0) {
      mois--;
      jours += new Date(auj.getFullYear(), auj.getMonth(), 0).getDate();
    }
    if (mois < 0) { ans--; mois += 12; }

    const total = Math.round((auj - d) / 86400000);
    if (total === 0) return { texte: "aujourd'hui", sous: "recruté ce jour" };

    const p = [];
    if (ans) p.push(ans + " an" + (ans > 1 ? "s" : ""));
    if (mois) p.push(mois + " mois");
    if (jours || !p.length) p.push(jours + " j");

    return { texte: p.join(" "),
             sous: total + " jour" + (total > 1 ? "s" : "") + " au total" };
  }

  /* ---- Départs et archives -------------------------------------------------------- */

  function bandeauDepart(u) {
    const d = u.depart;
    const m = MNStore.motifDepart(d.motif);
    return '<div class="depart">' +
      '<div class="depart__tete">' + U.icone("sortie") +
        "<b>" + U.esc(m.nom) + "</b>" +
        "<span>le " + U.esc(jourCourt(d.le)) +
          (d.par ? " · par " + U.esc(d.par) : "") + "</span>" +
      "</div>" +
      (d.note ? '<p class="depart__note">' + U.esc(d.note) + "</p>" : "") +
      '<p class="champ__aide">Cette fiche est conservée telle quelle : ancienneté, ' +
        "carrière, formations et avertissements restent lisibles. Ce qui s'est passé " +
        "ne bouge plus, mais ce qui est écrit dessus se corrige encore.</p>" +
    "</div>";
  }

  /**
   * Faire partir quelqu'un, ou corriger un départ déjà écrit.
   *
   * La même fenêtre pour les deux : ce sont les mêmes trois renseignements.
   * En correction, elle part de ce qui est écrit, et celui qui corrige ne se
   * réattribue pas l'archivage — c'est quelqu'un d'autre qui l'a fait.
   */
  function archiver(u, corriger) {
    const auj = MNDuty.jourLocal();
    const d0 = (corriger && u.depart) || null;
    const motifDepart = d0 ? d0.motif : MNStore.MOTIFS_DEPART[0].id;
    const corps = document.createElement("div");
    corps.className = "pile";
    corps.innerHTML =
      '<p class="champ__aide">' + (d0
        ? "On corrige ce qui est écrit sur ce départ. Le reste de la fiche — " +
          "carrière, heures, avertissements — ne bouge pas."
        : U.esc(u.pseudo) + " quittera l'équipe et ne pourra plus " +
          "se connecter. <b>Rien n'est supprimé</b> : sa fiche part aux archives avec toute " +
          "son histoire, et tu pourras la rouvrir ou le réintégrer plus tard.") + "</p>" +
      '<div class="champ"><span class="champ__label">Motif</span>' +
        '<div class="motifs">' + MNStore.MOTIFS_DEPART.map(m =>
          '<button type="button" class="motif' + (m.id === motifDepart ? " est-choisie" : "") +
          '" data-m="' + U.esc(m.id) + '">' + U.esc(m.nom) + "</button>").join("") +
      "</div></div>" +
      '<div style="max-width:220px">' +
        U.champ({ id: "d-date", label: "Date du départ", type: "date",
                  valeur: (d0 && d0.le) || auj, plafond: auj }) +
      "</div>" +
      U.champ({ id: "d-note", label: "Précisions (facultatif)", type: "zone", max: 600,
                valeur: (d0 && d0.note) || "",
                repere: "Ce qu'il faut retenir de ce départ…" });

    let motif = motifDepart;
    corps.querySelectorAll("[data-m]").forEach(b => b.addEventListener("click", () => {
      motif = b.dataset.m;
      corps.querySelectorAll("[data-m]").forEach(x => x.classList.toggle("est-choisie", x === b));
    }));

    U.modale({
      titre: (d0 ? "Corriger le départ de " : "Archiver ") + u.pseudo, corps,
      actions: [
        { label: "Annuler", onClick: f => f() },
        { label: d0 ? "Enregistrer" : "Archiver la fiche",
          variante: "principal", icone: d0 ? "check" : "sortie",
          onClick: async (fermer, k) => {
            const depart = {
              le: k.querySelector("#d-date").value || auj, motif,
              note: k.querySelector("#d-note").value.trim(),
              /* Qui a archivé reste qui a archivé : corriger une date ne fait
                 pas de celui qui corrige l'auteur du départ. */
              par: (d0 && d0.par) || moi.pseudo
            };

            if (!d0) {
              /* On bascule sur les archives : c'est là qu'il se trouve
                 désormais, le laisser sur une liste où il n'est plus serait
                 déroutant. */
              vueArchives = true; tranche = null; filtre = "";
              sel = u.id;
            }

            const r = await appliquer(
              { op: "depart", uid: u.id, depart },
              () => MNStore.archiverUser(u, depart, depart.par));
            if (!r.ok) {
              return U.toast(
                (d0 ? "Correction impossible : " : "Archivage impossible : ") + r.error, "err");
            }

            fermer();
            U.toast(u.pseudo + " est archivé — sa fiche reste consultable" + suite(r), "ok");
          } }
      ]
    });
  }

  /**
   * Écrire directement une fiche d'archive.
   *
   * L'atelier a existé avant le site : des gens sont partis sans jamais avoir
   * eu de fiche, et on veut quand même pouvoir dire qu'ils étaient là. La
   * fiche naît archivée — elle ne passe pas par l'équipe en poste.
   */
  function ajouterAuxArchives() {
    if (!brouillon.roles.length) return U.toast("Crée d'abord un grade", "err");
    const auj = MNDuty.jourLocal();
    const plusBas = brouillon.roles[brouillon.roles.length - 1];

    const corps = document.createElement("div");
    corps.className = "pile";
    corps.innerHTML =
      '<p class="champ__aide">Pour quelqu\'un qui a quitté l\'atelier sans avoir eu de ' +
        "fiche ici. Elle sera créée <b>directement dans les archives</b> : la personne " +
        "ne rejoint pas l'équipe et ne peut pas se connecter.</p>" +
      '<div class="cols-2">' +
        U.champ({ id: "x-pseudo", label: "Prénom & Nom", max: 40, repere: "Ex. Rico Martin" }) +
        U.champ({ id: "x-role", label: "Grade qu'il tenait", type: "liste",
                  valeur: plusBas.id,
                  options: brouillon.roles.map(r => ({ valeur: r.id, nom: r.name })) }) +
      "</div>" +
      '<div class="champ"><span class="champ__label">Motif du départ</span>' +
        '<div class="motifs">' + MNStore.MOTIFS_DEPART.map((m, i) =>
          '<button type="button" class="motif' + (i === 0 ? " est-choisie" : "") +
          '" data-m="' + U.esc(m.id) + '">' + U.esc(m.nom) + "</button>").join("") +
      "</div></div>" +
      '<div class="cols-2">' +
        U.champ({ id: "x-hired", label: "Date d'arrivée", type: "date", plafond: auj,
                  aide: "Si tu ne sais plus, laisse vide : l'ancienneté restera " +
                        "inconnue plutôt que fausse." }) +
        U.champ({ id: "x-left", label: "Date du départ", type: "date", valeur: auj,
                  plafond: auj }) +
      "</div>" +
      U.champ({ id: "x-note", label: "Précisions (facultatif)", type: "zone", max: 600,
                repere: "Ce qu'il faut retenir de son passage…" });

    let motif = MNStore.MOTIFS_DEPART[0].id;
    corps.querySelectorAll("[data-m]").forEach(b => b.addEventListener("click", () => {
      motif = b.dataset.m;
      corps.querySelectorAll("[data-m]").forEach(x => x.classList.toggle("est-choisie", x === b));
    }));

    U.modale({
      titre: "Ajouter aux archives", corps,
      actions: [
        { label: "Annuler", onClick: f => f() },
        { label: "Créer la fiche", variante: "principal", icone: "plus",
          onClick: async (fermer, k) => {
            const pseudo = k.querySelector("#x-pseudo").value.trim();
            if (pseudo.length < 2) return U.toast("Nom trop court", "err");
            /* Le contrôle porte sur tout le monde, archives comprises : deux
               fiches du même nom seraient impossibles à démêler. */
            if (brouillon.users.some(x => x.pseudo.toLowerCase() === pseudo.toLowerCase())) {
              /* Une fiche d'archive ne se connecte pas : deux homonymes au
                 répertoire ne gênent personne. */
              return U.toast("Ce nom est déjà porté par quelqu'un de présent", "err");
            }

            const le = k.querySelector("#x-left").value || auj;
            const arrivee = k.querySelector("#x-hired").value;
            const roleId = k.querySelector("#x-role").value;
            const rr = brouillon.roles.find(x => x.id === roleId);
            const id = MNStore.uniqueId(pseudo, brouillon.users.map(x => x.id));

            const fiche = {
              id, pseudo, roleId,
              active: false, hidden: false, masques: [], pin: null,
              createdAt: new Date().toISOString(),
              /* Sans date d'arrivée connue, on prend celle du départ : la
                 fiche affichera une ancienneté nulle, ce qui se lit comme
                 « on ne sait pas » plutôt que comme un chiffre inventé. */
              hiredAt: arrivee || le,
              trainings: [], note: "",
              avertissements: [],
              depart: {
                le, motif,
                note: k.querySelector("#x-note").value.trim(),
                par: moi.pseudo
              },
              history: [{
                roleId, roleName: rr ? rr.name : roleId,
                at: new Date((arrivee || le) + "T12:00:00").toISOString(),
                by: moi.pseudo, note: "Entrée dans l'entreprise"
              }]
            };

            vueArchives = true; tranche = null; filtre = "";
            sel = id;

            const res = await appliquer(
              { op: "recrue", user: fiche },
              () => brouillon.users.push(fiche));
            if (!res.ok) return U.toast("Création impossible : " + res.error, "err");

            fermer();
            U.toast(pseudo + " est ajouté aux archives" + suite(res), "ok");
          } }
      ]
    });
  }

  async function reintegrer(u) {
    const ok = await U.confirmer({
      titre: "Réintégrer " + u.pseudo,
      message: "Sa fiche revient dans l'équipe avec toute son histoire, et il pourra de " +
        "nouveau se connecter. Son grade est celui qu'il avait en partant.",
      confirmer: "Réintégrer"
    });
    if (!ok) return;

    vueArchives = false; tranche = null; filtre = "";
    sel = u.id;

    const r = await appliquer(
      { op: "retour", uid: u.id },
      () => MNStore.reintegrerUser(u));
    if (!r.ok) return U.toast("Réintégration impossible : " + r.error, "err");

    U.toast(u.pseudo + " a rejoint l'équipe" + suite(r), "ok");
  }

  /* ---- Avertissements ------------------------------------------------------------
     Une sanction se lit et se conteste : elle porte un motif, une date et le
     nom de qui l'a donnée. Chacun voit les siennes — un avertissement qu'on
     ignore ne sert à rien — mais seuls ceux qui gèrent l'équipe voient ceux
     des autres. */

  const voitAvert = u =>
    V2Shell.peut("warn", "users", "admin") || (moi && u.id === moi.uid);

  function tuileAvert(u) {
    const b = MNStore.avertBilan(u);
    if (!b.total) {
      return U.tuile({ label: "Avertissements", valeur: "0", icone: "alerte", pied: "aucun" });
    }
    const g = MNStore.graviteDe(b.pire);
    return '<div class="tuile' + (b.actifs ? " tuile--alerte" : "") + '">' +
      '<span class="tuile__label">' + U.icone("alerte") + "Avertissements</span>" +
      '<span class="tuile__val"' + (b.actifs ? ' style="color:' + U.esc(g.couleur) + '"' : "") +
        ">" + b.actifs + "</span>" +
      '<span class="tuile__pied">' + U.esc(b.actifs
        ? "en cours" + (b.total > b.actifs ? " · " + (b.total - b.actifs) + " sans effet" : "")
        : b.total + " au total, aucun en cours") + "</span>" +
    "</div>";
  }

  function blocAvert(u) {
    const l = u.avertissements || [];
    const b = MNStore.avertBilan(u);
    const sien = moi && u.id === moi.uid;
    const peut = peutAvertir && !sien;

    const corps = !l.length
      ? '<p class="champ__aide">' + (sien
          ? "Aucun avertissement à ton dossier."
          : "Aucun avertissement. Rien à signaler.") + "</p>"
      : (b.actifs > 1
          ? '<div style="margin-bottom:var(--e-3)">' + U.alerte({
              ton: "alerte", titre: b.actifs + " avertissements en cours",
              texte: "Cumul de gravité : " + b.poids + "."
            }) + "</div>"
          : "") +
        '<div class="pile pile--sm">' + l.map(a => ligneAvert(a, peut)).join("") + "</div>";

    return '<section class="eq-bloc"><h3>Avertissements' +
      (l.length ? '<span class="eq-bloc__n">' + l.length + "</span>" : "") +
      (peut
        ? '<span class="pousse">' + U.bouton("Donner un avertissement",
            { variante: "fantome", taille: "sm", icone: "plus", action: "warn2" }) + "</span>"
        : "") +
      "</h3>" + corps + "</section>";
  }

  function ligneAvert(a, peut) {
    const g = MNStore.graviteDe(a.gravite);
    const actif = MNStore.avertActif(a);

    return '<div class="av' + (actif ? "" : " est-eteint") +
      '" style="--grav:' + U.esc(g.couleur) + '">' +
      '<span class="av__pastille">' + U.esc(g.court) + "</span>" +
      '<div class="av__corps">' +
        "<b>" + U.esc(a.motif) + "</b>" +
        (a.note ? '<p class="av__note">' + U.esc(a.note) + "</p>" : "") +
        '<div class="av__meta">' + U.esc(dateheure(a.at)) +
          (a.by ? " · par " + U.esc(a.by) : "") +
          (a.leve
            ? ' · <i class="av__leve">levé' + (a.levePar ? " par " + U.esc(a.levePar) : "") +
              (a.leveLe ? " le " + U.esc(jourCourt(String(a.leveLe).slice(0, 10))) : "") + "</i>"
            : "") +
        "</div>" +
      "</div>" +
      (peut
        ? '<div class="av__acts">' +
            U.bouton("", { icone: "crayon", variante: "fantome", taille: "sm",
              titre: "Corriger cet avertissement", action: "modifier|" + a.id }) +
            (a.leve ? "" : U.bouton("", { icone: "check", variante: "fantome", taille: "sm",
              titre: "Lever cet avertissement", action: "lever|" + a.id })) +
            U.bouton("", { icone: "poubelle", variante: "fantome", taille: "sm",
              titre: "Retirer — erreur de saisie", action: "retirer|" + a.id }) +
          "</div>"
        : "") +
    "</div>";
  }

  /**
   * Fenêtre de saisie d'un avertissement, et de correction d'un existant.
   *
   * Corriger plutôt que retirer et refaire : on garde ainsi la date des
   * faits, l'auteur, et on ne réannonce pas sur Discord ce qui l'a déjà été.
   */
  function avertir(u, dejaLa) {
    const auj = MNDuty.jourLocal();
    const depart = (dejaLa && dejaLa.gravite) || "simple";
    const corps = document.createElement("div");
    corps.className = "pile";
    corps.innerHTML =
      '<p class="champ__aide">' + (dejaLa
        ? "La correction ne repart pas sur Discord : l'avertissement a déjà " +
          "été annoncé. Sa date et son auteur ne changent pas."
        : "Il partira sur Discord si un salon lui est réservé, et " +
          U.esc(u.pseudo) + " le verra sur sa propre fiche.") + "</p>" +
      '<div class="champ"><span class="champ__label">Gravité</span>' +
        '<div class="gravites">' + MNStore.GRAVITES.map(g =>
          '<button type="button" class="grav' + (g.id === depart ? " est-choisie" : "") +
          '" data-g="' + U.esc(g.id) + '" style="--grav:' + U.esc(g.couleur) + '">' +
          U.esc(g.nom) + "</button>").join("") + "</div></div>" +
      U.champ({ id: "a-motif", label: "Motif", max: 120,
                valeur: (dejaLa && dejaLa.motif) || "",
                repere: "Ex. Véhicule rendu sans les freins" }) +
      U.champ({ id: "a-note", label: "Précisions (facultatif)", type: "zone", max: 600,
                valeur: (dejaLa && dejaLa.note) || "",
                repere: "Ce qui s'est passé, ce qui est attendu ensuite…" }) +
      U.champ({ id: "a-date", label: "Date des faits", type: "date",
                valeur: String(dejaLa && dejaLa.at || "").slice(0, 10) || auj,
                plafond: auj,
                aide: "Il compte tant qu'un responsable ne l'a pas levé." });

    let gravite = depart;
    corps.querySelectorAll("[data-g]").forEach(b => b.addEventListener("click", () => {
      gravite = b.dataset.g;
      corps.querySelectorAll("[data-g]").forEach(x => x.classList.toggle("est-choisie", x === b));
    }));

    U.modale({
      titre: "Avertir " + u.pseudo, corps,
      actions: [
        { label: "Annuler", onClick: f => f() },
        { label: dejaLa ? "Enregistrer" : "Donner l'avertissement",
          variante: "principal", icone: dejaLa ? "check" : "alerte",
          onClick: async (fermer, k, btn) => {
            const motif = k.querySelector("#a-motif").value.trim();
            if (motif.length < 3) {
              return U.toast("Écris un motif — c'est le cœur de l'avertissement", "err");
            }

            /* Seul le jour est demandé : pour aujourd'hui on garde l'heure
               courante, pour une date passée midi — un horaire neutre. */
            const j = k.querySelector("#a-date").value;
            let quand = new Date();
            if (j && j !== MNDuty.jourLocal()) quand = new Date(j + "T12:00:00");
            if (isNaN(quand) || quand > new Date()) quand = new Date();

            btn.disabled = true;

            /* ---- Correction d'un avertissement déjà posé ---- */
            if (dejaLa) {
              const maj = {
                gravite, motif,
                note: k.querySelector("#a-note").value.trim(),
                at: quand.toISOString()
              };
              const rc = await appliquer(
                Object.assign({ op: "avert-maj", uid: u.id, id: dejaLa.id }, maj),
                () => { Object.assign(dejaLa, maj); });
              if (!rc.ok) {
                btn.disabled = false;
                return U.toast("Enregistrement impossible : " + rc.error, "err");
              }
              fermer();
              return U.toast("Avertissement corrigé" + suite(rc), "ok");
            }

            /* On construit l'avertissement ici : le serveur le range tel
               quel, et à défaut c'est lui qu'on écrit dans le brouillon. */
            const a = MNStore.normAvertissement({
              id: MNStore.uniqueId("av-" + MNDuty.jourLocal(),
                (u.avertissements || []).map(x => x.id)),
              at: quand.toISOString(), by: moi.pseudo,
              gravite, motif,
              note: k.querySelector("#a-note").value.trim()
            });

            const r = await appliquer(
              { op: "avert-add", uid: u.id, avert: a },
              () => {
                u.avertissements = [a].concat(u.avertissements || []).slice(0, 60);
              });

            if (!r.ok) {
              btn.disabled = false;
              return U.toast("Enregistrement impossible : " + r.error, "err");
            }
            fermer();

            const d = await MNWebhook.sendAvertissement({
              action: "pose", pseudo: u.pseudo,
              gravite: MNStore.graviteDe(a.gravite).nom,
              motif: a.motif, note: a.note, by: moi.pseudo
            });
            U.toast(d.ok
              ? "Avertissement donné et annoncé sur Discord" + suite(r)
              : d.skipped
                ? "Avertissement donné (aucun salon Discord dédié)" + suite(r)
                : "Avertissement donné" + suite(r) + ", mais Discord : " + d.error,
              d.ok || d.skipped ? "ok" : "info");
          } }
      ]
    });
  }

  async function leverAvert(u, id) {
    const a = (u.avertissements || []).find(x => x.id === id);
    if (!a) return;
    const ok = await U.confirmer({
      titre: "Lever cet avertissement",
      message: "« " + a.motif + " » cessera de compter, mais restera sur la fiche de " +
        u.pseudo + " avec la mention « levé par " + moi.pseudo + " ».",
      confirmer: "Lever"
    });
    if (!ok) return;

    const r = await appliquer(
      { op: "avert-lever", uid: u.id, id, par: moi.pseudo },
      () => MNStore.leverAvertissement(u, id, moi.pseudo));
    if (!r.ok) return U.toast("Levée impossible : " + r.error, "err");

    MNWebhook.sendAvertissement({
      action: "leve", pseudo: u.pseudo,
      gravite: MNStore.graviteDe(a.gravite).nom, motif: a.motif, by: moi.pseudo
    });
    U.toast("Avertissement levé" + suite(r), "ok");
  }

  async function retirerAvert(u, id) {
    const a = (u.avertissements || []).find(x => x.id === id);
    if (!a) return;
    const ok = await U.confirmer({
      titre: "Retirer cet avertissement",
      message: "« " + a.motif + " » disparaîtra de la fiche sans laisser de trace. " +
        "À réserver aux erreurs de saisie : pour annuler une sanction méritée, " +
        "mieux vaut la lever.",
      confirmer: "Retirer", danger: true
    });
    if (!ok) return;

    const r = await appliquer(
      { op: "avert-retirer", uid: u.id, id },
      () => MNStore.retirerAvertissement(u, id));
    if (!r.ok) return U.toast("Retrait impossible : " + r.error, "err");

    MNWebhook.sendAvertissement({
      action: "retire", pseudo: u.pseudo,
      gravite: MNStore.graviteDe(a.gravite).nom, motif: a.motif, by: moi.pseudo
    });
    U.toast("Avertissement retiré" + suite(r), "ok");
  }

  /* ---- Montée de grade -------------------------------------------------------------- */

  function promouvoir(u) {
    const actuel = grade(u);
    const auj = MNDuty.jourLocal();
    const deux = deuxGarages(u);
    const autre = deux ? MNStore.ateliersDe(u).filter(a => a !== ici())[0] : "";
    const gradeAutre = autre
      ? (brouillon.roles.find(x => x.id === MNStore.roleIdDe(u, autre)) || {}).name || ""
      : "";

    const corps = document.createElement("div");
    corps.className = "pile";
    corps.innerHTML =
      '<p class="champ__aide">Grade actuel : <b style="color:' + U.esc(actuel.color) + '">' +
        U.esc(actuel.name) + "</b></p>" +
      U.champ({ id: "p-role", label: "Nouveau grade", type: "liste", valeur: gradeIdIci(u),
                options: brouillon.roles.map(r => ({ valeur: r.id, nom: r.name })) }) +
      U.champ({ id: "p-date", label: "Date de la montée", type: "date", valeur: auj,
                plafond: auj }) +
      U.champ({ id: "p-note", label: "Motif (facultatif)", max: 80,
                repere: "Ex. promotion après formation remorquage" }) +
      '<p class="champ__aide">La date est celle du jour, mais tu peux la reculer si la ' +
        "promotion a eu lieu avant d'être notée ici. L'ancien grade reste dans la carrière.</p>" +
      /* Une promotion vaut là où on la fait : le dire avant, plutôt que de
         laisser découvrir après coup que l'autre garage n'a pas bougé. */
      (deux
        ? '<p class="champ__aide">' + U.esc(u.pseudo) + " travaille dans les deux garages. " +
          "Ce changement vaut pour le <b>" + U.esc(MNStore.nomAtelier(ici())) + "</b> ; au " +
          U.esc(MNStore.nomAtelier(autre)) + ", son grade " +
          (gradeAutre ? "reste " + U.esc(gradeAutre) : "ne change pas") + ".</p>"
        : "");

    U.modale({
      titre: "Changer le grade de " + u.pseudo, corps,
      actions: [
        { label: "Annuler", onClick: f => f() },
        { label: "Valider la montée", variante: "principal", icone: "etoile",
          onClick: async (fermer, k) => {
            const roleId = k.querySelector("#p-role").value;
            if (roleId === gradeIdIci(u)) return U.toast("C'est déjà son grade actuel", "info");

            /* On ne se retire pas soi-même la gestion de l'équipe. */
            if (u.id === moi.uid) {
              const p = (brouillon.roles.find(x => x.id === roleId) || {}).perms || [];
              if (["admin", "users", "promote"].every(x => p.indexOf(x) === -1)) {
                return U.toast("Ce grade te retirerait la gestion de l'équipe", "err");
              }
            }

            /* Seul le jour est demandé. Pour aujourd'hui on garde l'heure
               courante, ce qui ordonne correctement plusieurs changements le
               même jour ; pour une date passée, midi — un horaire neutre que
               ni le fuseau ni l'heure d'été ne font changer de journée. */
            const jour = k.querySelector("#p-date").value;
            let quand = new Date();
            if (jour && jour !== MNDuty.jourLocal()) quand = new Date(jour + "T12:00:00");
            if (isNaN(quand) || quand > new Date()) quand = new Date();

            const vers = brouillon.roles.find(x => x.id === roleId);
            const note = k.querySelector("#p-note").value.trim();

            const r = await appliquer(
              { op: "promotion", uid: u.id, roleId, roleName: vers ? vers.name : roleId,
                par: moi.pseudo, note, at: quand.toISOString(), atelier: ici() },
              () => MNStore.recordPromotion(u, roleId, brouillon.roles, moi.pseudo, note,
                quand.toISOString(), ici()));
            if (!r.ok) return U.toast("Promotion impossible : " + r.error, "err");

            fermer();
            U.toast(u.pseudo + " passe " + (vers ? vers.name : roleId) +
              (deux ? " au " + MNStore.nomAtelier(ici()) : "") +
              " (le " + quand.toLocaleDateString("fr-FR") + ")" + suite(r), "ok");
          } }
      ]
    });
  }

  /* ---- Modification de la fiche ----------------------------------------------------- */

  function modifier(u) {
    let formations = (u.trainings || []).slice();

    const corps = document.createElement("div");
    corps.className = "pile";
    corps.innerHTML =
      '<div class="cols-2">' +
        U.champ({ id: "f-pseudo", label: "Prénom & Nom", valeur: u.pseudo, max: 40 }) +
        U.champ({ id: "f-emb", label: "Date de recrutement", type: "date",
                  valeur: u.hiredAt || "" }) +
      "</div>" +
      '<div class="champ"><span class="champ__label">Formations</span>' +
        '<div class="rang" id="f-tags"></div>' +
        '<div class="rang" style="margin-top:var(--e-2)">' +
          '<input class="saisie" id="f-new" placeholder="Ex. Remorquage" maxlength="40" ' +
            'style="flex:1">' +
          U.bouton("Ajouter", { variante: "fantome", taille: "sm", icone: "plus",
                                action: "addtag", type: "button" }) +
        "</div></div>" +
      /* Une liste des groupes déjà écrits plutôt qu'une saisie libre : le
         rapprochement se fait sur le nom, deux orthographes le cassent. */
      '<div class="champ"><span class="champ__label">Photo</span>' +
        '<div class="rang" style="align-items:center;gap:var(--e-3)">' +
          '<span class="avatar av-apercu" id="f-photo-v">' + vignette(u) + "</span>" +
          U.bouton("Choisir", { variante: "fantome", taille: "sm", action: "photo" }) +
          (u.photo
            ? U.bouton("Retirer", { variante: "fantome", taille: "sm", action: "photox" })
            : "") +
        "</div>" +
        '<p class="champ__aide">Elle remplace les initiales, dans le même carré : ' +
          "une fiche ne s'allonge pas parce qu'on a mis une photo.</p></div>" +
      '<div class="champ"><label class="champ__label" for="f-groupe">Groupe</label>' +
        '<input class="saisie" id="f-groupe" maxlength="60" list="f-groupes" ' +
          'placeholder="Aucun — laisse vide" value="' + U.esc(u.groupe || "") + '">' +
        '<datalist id="f-groupes">' +
          MNStore.groupesConnus().map(g =>
            '<option value="' + U.esc(g) + '">').join("") + "</datalist>" +
        '<p class="champ__aide">Le gang ou l\'organisation dont la personne fait ' +
          "partie, s'il y en a un. Écris-le pareil que sur la blacklist : c'est ce " +
          "nom qui permet de voir, quand un groupe y est inscrit, qui en est.</p></div>" +
      U.champ({ id: "f-note", label: "Note interne", type: "zone", valeur: u.note || "",
                max: 400, repere: "Remarques, disponibilités…" }) +
      champAteliers("f-at", MNStore.ateliersDe(u)) +
      U.champ({ id: "f-actif", type: "bascule", label: "Compte actif", valeur: u.active }) +
      champMasques("f-masq", u) +
      '<p class="champ__aide">Masqué, l\'employé n\'apparaît plus dans la liste de gauche, ' +
        "mais son compte reste entier : il se connecte, fait ses bons et pointe son service " +
        "normalement. Le bouton en bas de la liste le réaffiche.</p>" +
      U.champ({ id: "f-hors", type: "bascule", label: "Exempter du minimum hebdomadaire",
                valeur: u.sansMinimum }) +
              U.champ({ id: "f-mini", label: "Heures minimum par semaine",
                type: "number", min: 0, plafond: 168, pas: 1,
                repere: MNStore.minimumDe(ici()) + " (celles du garage)",
                aide: "Laisse vide pour suivre le garage — " +
                  MNStore.nomAtelier(ici()) + " en demande " + MNStore.minimumDe(ici()) +
                  " h. Un chiffre ici ne vaut que pour cette personne.",
                valeur: u.minimum === null || u.minimum === undefined
                  ? "" : String(u.minimum) }) +
      '<p class="champ__aide">Ses heures restent comptées et affichées comme celles de ' +
        "tout le monde, dans le récapitulatif du dimanche comme ailleurs. Il n'est " +
        "simplement jamais signalé pour un minimum non atteint." +
        (MNStore.estMasquePartout(u)
          ? " Ce compte est masqué des deux garages : il en est déjà exempté."
          : "") +
        "</p>";

    /* On ne se désactive pas soi-même : la case reste bloquée sur « actif ». */
    if (u.id === moi.uid) corps.querySelector("#f-actif").disabled = true;

    const tags = corps.querySelector("#f-tags");
    function peindre() {
      tags.innerHTML = formations.length
        ? formations.map((t, i) =>
            '<span class="etiq">' + U.esc(t) +
            ' <button type="button" data-rm="' + i + '" aria-label="Retirer" ' +
            'style="background:none;border:0;color:inherit;cursor:pointer">×</button></span>').join("")
        : '<span class="champ__aide">aucune</span>';
      tags.querySelectorAll("[data-rm]").forEach(b => b.addEventListener("click", () => {
        formations.splice(Number(b.dataset.rm), 1); peindre();
      }));
    }
    peindre();

    const ajouter = () => {
      const n = corps.querySelector("#f-new");
      const v = n.value.trim();
      if (!v) return;
      if (formations.some(t => t.toLowerCase() === v.toLowerCase())) {
        return U.toast("Déjà présente", "info");
      }
      formations.push(v); n.value = ""; peindre(); n.focus();
    };
    /* La photo se choisit avec la bibliothèque d'images du site. */
    let photo = u.photo || "";
    const majPhoto = () => {
      const v = corps.querySelector("#f-photo-v");
      if (v) v.innerHTML = vignette(Object.assign({}, u, { photo }));
    };
    const bp = corps.querySelector('[data-a="photo"]');
    if (bp) bp.addEventListener("click", () => {
      MNImagier.choisir(photo, ref => {
        const v = String(ref || "");
        /* « Aucune » rend une chaîne vide : c'est un choix, pas une erreur. */
        if (v && !/^srv:|^assets\/img\//.test(v)) {
          return U.toast("Choisis une image : une icône du site ne fait pas une photo", "err");
        }
        photo = v;
        majPhoto();
      });
    });
    const xp = corps.querySelector('[data-a="photox"]');
    if (xp) xp.addEventListener("click", () => { photo = ""; majPhoto(); });

    corps.querySelector('[data-a="addtag"]').addEventListener("click", ajouter);
    corps.querySelector("#f-new").addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); ajouter(); }
    });

    U.modale({
      titre: "Fiche de " + u.pseudo, corps,
      actions: [
        { label: "Annuler", onClick: f => f() },
        { label: "Enregistrer", variante: "principal", icone: "check",
          onClick: async (fermer, k) => {
            const pseudo = k.querySelector("#f-pseudo").value.trim();
            if (pseudo.length < 2) return U.toast("Nom trop court", "err");
            const souci = MNStore.soucisHomonyme(brouillon.users, pseudo, u.id, !!u.pin);
            if (souci) {
              return U.toast(souci + " (le code se règle dans l'administration)", "err");
            }

            const champs = {
              pseudo,
              hiredAt: k.querySelector("#f-emb").value || u.hiredAt,
              trainings: formations,
              groupe: k.querySelector("#f-groupe").value.trim(),
              photo,
              note: k.querySelector("#f-note").value.trim(),
              active: u.id === moi.uid ? true : k.querySelector("#f-actif").checked,
              masques: lireMasques(k, "f-masq"),
              sansMinimum: k.querySelector("#f-hors").checked,
              /* Vide = celles du garage. `null` et non 0 : zéro heure est un
                 réglage à part entière, « rien de particulier » en est un autre. */
              minimum: (function (v) {
                const s = String(v == null ? "" : v).trim();
                if (!s) return null;
                const n = Math.round(Number(s));
                return isNaN(n) ? null : Math.max(0, Math.min(168, n));
              })(k.querySelector("#f-mini").value),
              ateliers: lireAteliers(k, "f-at")
            };

            /* On garde la personne à l'écran même si elle vient d'être masquée. */
            if (champs.masques.indexOf(ici()) !== -1 && !voirMasques && peutEditer) {
              voirMasques = true;
            }

            const r = await appliquer(
              Object.assign({ op: "fiche", uid: u.id }, champs),
              () => Object.assign(u, champs));
            if (!r.ok) return U.toast("Enregistrement impossible : " + r.error, "err");

            fermer();
            U.toast("Fiche mise à jour" + suite(r), "ok");
          } }
      ]
    });
  }

  /* ---- Recrutement ------------------------------------------------------------------- */

  function recruter() {
    /* Le dernier de la liste : c'est le bas de la hiérarchie, telle que
       l'atelier l'a rangée dans Administration → Rôles. Compter les
       permissions paraissait plus malin, mais donnait un choix imprévisible
       dès que deux grades en avaient autant — et pouvait proposer un
       administrateur. */
    const plusBas = brouillon.roles[brouillon.roles.length - 1];
    if (!plusBas) return U.toast("Crée d'abord un grade dans l'administration", "err");

    const auj = new Date().toISOString().slice(0, 10);
    const corps = document.createElement("div");
    corps.className = "pile";
    corps.innerHTML =
      '<div class="cols-2">' +
        U.champ({ id: "n-pseudo", label: "Prénom & Nom (sert à se connecter)", max: 40,
                  repere: "Ex. Rico Martin" }) +
        U.champ({ id: "n-role", label: "Grade d'entrée", type: "liste", valeur: plusBas.id,
                  options: brouillon.roles.map(r => ({ valeur: r.id, nom: r.name })) }) +
        U.champ({ id: "n-emb", label: "Date de recrutement", type: "date", valeur: auj }) +
        U.champ({ id: "n-pin", label: "Code d'accès (facultatif)", type: "password",
                  max: 24, clavier: "numeric" }) +
      "</div>" +
      champAteliers("n-at", [ici()]);

    U.modale({
      titre: "Nouvel employé", corps,
      actions: [
        { label: "Annuler", onClick: f => f() },
        { label: "Recruter", variante: "principal", icone: "plus",
          onClick: async (fermer, k) => {
            const pseudo = k.querySelector("#n-pseudo").value.trim();
            if (pseudo.length < 2) return U.toast("Nom trop court", "err");
            const pin = k.querySelector("#n-pin").value.trim();
            /* Les homonymes sont permis — ça arrive — à condition que chacun ait
               un code : c'est lui qui les distinguera à la connexion. */
            const souci = MNStore.soucisHomonyme(brouillon.users, pseudo, "", !!pin);
            if (souci) return U.toast(souci, "err");

            const id = MNStore.uniqueId(pseudo, brouillon.users.map(x => x.id));
            const roleId = k.querySelector("#n-role").value;
            const rr = brouillon.roles.find(x => x.id === roleId);
            const emb = k.querySelector("#n-emb").value || auj;

            const nouveau = {
              id, pseudo, roleId, active: true,
              ateliers: lireAteliers(k, "n-at"),
              pin: pin ? MNAuth.hashPin(id, pin) : null,
              createdAt: new Date().toISOString(),
              hiredAt: emb,
              trainings: [], note: "",
              avertissements: [], depart: null,
              history: [{
                roleId, roleName: rr ? rr.name : roleId,
                at: new Date(emb + "T12:00:00").toISOString(),
                by: moi.pseudo, note: "Entrée dans l'entreprise"
              }]
            };
            sel = id;

            const r = await appliquer(
              { op: "recrue", user: nouveau },
              () => brouillon.users.push(nouveau));
            if (!r.ok) return U.toast("Recrutement impossible : " + r.error, "err");

            fermer();
            U.toast(pseudo + " a rejoint l'équipe" + suite(r), "ok");
          } }
      ]
    });
  }
})();
