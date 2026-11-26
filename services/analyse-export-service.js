// Génère le rapport PDF de l'analyse budgétaire d'un exercice.
//
// Pages du rapport :
//   1. Synthèse des indicateurs annuels
//   2. Graphique « Trajectoire budgétaire »
//   3. Graphique « Évolution des dépenses »
//   4. Tableau du détail mensuel

const COULEUR_ENTETE = [51, 78, 104]
const COULEUR_TABLEAU = [79, 109, 138]
const COULEUR_TITRE = [45, 65, 85]
const COULEUR_PIED_DE_PAGE = [110, 120, 130]

// ---------- Formatage des valeurs ----------

function nombre(valeur) {
  const n = Number(valeur)
  return Number.isFinite(n) ? n : 0
}

// 1234567.5 -> "1 234 567,50" ; 1234567 -> "1 234 567"
function formatNombre(valeur) {
  const [entier, decimales] = nombre(valeur).toFixed(2).split(".")
  const entierAvecEspaces = entier.replace(/\B(?=(\d{3})+(?!\d))/g, " ")
  return Number(decimales) === 0 ? entierAvecEspaces : `${entierAvecEspaces},${decimales}`
}

// Accepte un ratio (0.25) ou un pourcentage (25) -> "25 %"
function formatPourcentage(valeur) {
  const n = nombre(valeur)
  const pourcentage = Math.abs(n) <= 1 ? n * 100 : n
  return `${formatNombre(pourcentage)} %`
}

// ---------- Fonction principale ----------

/**
 * @param {object} params
 * @param {number|string} params.annee              Année de l'exercice
 * @param {object} params.budget                    Indicateurs annuels du budget
 * @param {object[]} params.lignesMensuelles        Lignes mensuelles triées (moisLabel, ca_export, ..., amortissements)
 * @param {number|null} params.totalAmortissements  Total annuel ; null pour ne pas afficher les amortissements
 * @param {HTMLElement|null} params.graphiqueTrajectoire
 * @param {HTMLElement|null} params.graphiqueDepenses
 */
export async function exporterAnalysePDF({
  annee,
  budget,
  lignesMensuelles,
  totalAmortissements = null,
  graphiqueTrajectoire,
  graphiqueDepenses,
}) {
  if (!budget) throw new Error("Aucun budget disponible.")
  if (!lignesMensuelles?.length) throw new Error("Aucune donnée mensuelle disponible.")

  const { jsPDF } = await import("jspdf")
  const { default: autoTable } = await import("jspdf-autotable")
  const { toPng } = await import("html-to-image")

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" })
  const largeurPage = doc.internal.pageSize.getWidth()
  const hauteurPage = doc.internal.pageSize.getHeight()
  const avecAmortissements = totalAmortissements != null

  function ecrireTitre(texte, y = 18) {
    doc.setTextColor(...COULEUR_TITRE)
    doc.setFont("helvetica", "bold")
    doc.setFontSize(15)
    doc.text(texte, 14, y)
  }

  async function ajouterPageGraphique(element, titre) {
    if (!element) throw new Error(`Graphique introuvable : ${titre}`)

    const image = await toPng(element, { backgroundColor: "#ffffff", pixelRatio: 2, cacheBust: true })
    const { naturalWidth, naturalHeight } = await chargerImage(image)

    // Agrandit l'image au maximum sans dépasser la page, en gardant ses proportions
    const marge = 15
    const ratio = Math.min(
      (largeurPage - marge * 2) / naturalWidth,
      (hauteurPage - 48) / naturalHeight,
    )
    const largeur = naturalWidth * ratio
    const hauteur = naturalHeight * ratio

    doc.addPage()
    ecrireTitre(titre)
    doc.addImage(image, "PNG", (largeurPage - largeur) / 2, 28, largeur, hauteur)
  }

  // ----- Page 1 : synthèse annuelle -----
  doc.setFillColor(...COULEUR_ENTETE)
  doc.rect(0, 0, largeurPage, 39, "F")
  doc.setTextColor(255, 255, 255)
  doc.setFont("helvetica", "bold")
  doc.setFontSize(19)
  doc.text("SOMIDA - ANALYSE BUDGETAIRE", 14, 18)
  doc.setFontSize(11)
  doc.text(`Exercice ${annee}`, 14, 29)

  ecrireTitre("Synthèse des indicateurs annuels", 52)

  const indicateursAnnuels = [
    ["CA export", formatNombre(budget.ca_export), "MGA"],
    ["Charges d'exploitation", formatNombre(budget.charges_exploitation), "MGA"],
    ["Frais export", formatNombre(budget.frais_export), "MGA"],
    ["Masse salariale", formatNombre(budget.masse_salariale), "MGA"],
    ...(avecAmortissements ? [["Dotations aux amortissements", formatNombre(totalAmortissements), "MGA"]] : []),
    ["Résultat opérationnel", formatNombre(budget.resultat_operationnel), "MGA"],
    ["Marge opérationnelle", formatPourcentage(budget.marge_operationnelle), ""],
  ]

  autoTable(doc, {
    startY: 60,
    head: [["Indicateur", "Valeur", "Unité"]],
    body: indicateursAnnuels,
    theme: "striped",
    styles: { fontSize: 11, cellPadding: 4 },
    headStyles: { fillColor: COULEUR_TABLEAU },
    columnStyles: { 0: { cellWidth: 115 }, 1: { halign: "right" } },
    margin: { left: 14, right: 14 },
  })

  // ----- Pages 2 et 3 : graphiques -----
  await ajouterPageGraphique(graphiqueTrajectoire, "Trajectoire budgétaire - CA export et résultat")
  await ajouterPageGraphique(graphiqueDepenses, "Évolution mensuelle des dépenses")

  // ----- Page 4 : détail mensuel -----
  doc.addPage()
  ecrireTitre("Détail mensuel des indicateurs financiers")

  const colonnes = [
    { titre: "CA export", valeur: l => formatNombre(l.ca_export) },
    { titre: "Charges", valeur: l => formatNombre(l.charges_exploitation) },
    { titre: "Frais export", valeur: l => formatNombre(l.frais_export) },
    { titre: "Masse salariale", valeur: l => formatNombre(l.masse_salariale) },
    ...(avecAmortissements ? [{ titre: "Amortissements", valeur: l => formatNombre(l.amortissements) }] : []),
    { titre: "Résultat", valeur: l => formatNombre(l.resultat_operationnel) },
    { titre: "Marge", valeur: l => formatPourcentage(l.marge_operationnelle) },
  ]

  autoTable(doc, {
    startY: 26,
    head: [["Mois", ...colonnes.map(c => c.titre)]],
    body: lignesMensuelles.map(ligne => [ligne.moisLabel ?? "-", ...colonnes.map(c => c.valeur(ligne))]),
    theme: "grid",
    styles: { fontSize: 8, cellPadding: 2.5, overflow: "linebreak" },
    headStyles: { fillColor: COULEUR_TABLEAU },
    columnStyles: Object.fromEntries(colonnes.map((_, i) => [i + 1, { halign: "right" }])),
    margin: { left: 10, right: 10, bottom: 18 },
    showHead: "everyPage",
  })

  // ----- Pied de page sur toutes les pages -----
  const nombrePages = doc.getNumberOfPages()
  for (let page = 1; page <= nombrePages; page++) {
    doc.setPage(page)
    doc.setFontSize(9)
    doc.setTextColor(...COULEUR_PIED_DE_PAGE)
    doc.text(`Simplifie - SXMXDX | Page ${page}/${nombrePages}`, largeurPage - 14, hauteurPage - 8, { align: "right" })
  }

  doc.save(`SOMIDA_Analyse_Budgetaire_${annee}.pdf`)
}

// Charge une image (data URL) pour connaître ses dimensions réelles
async function chargerImage(source) {
  const image = new Image()
  image.src = source
  await image.decode()
  return image
}
