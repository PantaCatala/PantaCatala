import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Metodologia",
  description:
    "Explicació detallada de les fonts de dades, classificació d'entitats, i l'algorisme Menjòmetre.",
};

export default function MethodologyPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="flex-1 max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="font-heading text-3xl font-bold mb-8">La <em className="italic">metodologia</em></h1>

        <div className="glass p-4 sm:p-8 space-y-8 overflow-hidden">
          {/* Data Sources */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Fonts de dades
            </h2>

            <div className="space-y-4">
              <div>
                <h3 className="font-heading text-base font-bold text-foreground mb-1">
                  1. RAISC — Font primària
                </h3>
                <p className="text-foreground-muted leading-relaxed">
                  El <strong>Registre d&apos;Ajuts i Subvencions de Catalunya</strong> es
                  la font principal amb ~19,5 milions de registres (2016–2026). Proveeix
                  CIF del beneficiari, geografia (comarca, provincia, vegueria), tipologia
                  del beneficiari, jerarquia de finalitats a 3 nivells, i codi BDNS.
                  Publicat per la Generalitat de Catalunya.
                </p>
              </div>

              <div>
                <h3 className="font-heading text-base font-bold text-foreground mb-1">
                  2. BDNS — Font secundària
                </h3>
                <p className="text-foreground-muted leading-relaxed">
                  La <strong>Base de Datos Nacional de Subvenciones</strong> aporta ~300.000
                  registres actius (2022–2026) de subvencions d&apos;administracions estatals
                  i provincials que el RAISC no cobreix. Conte CIF i organisme atorgant,
                  pero sense geografia. Finestra mòbil de 4 anys (sense dades pre-2022).
                </p>
              </div>

              <div>
                <h3 className="font-heading text-base font-bold text-foreground mb-1">
                  3. Dades Obertes de Catalunya — Contractes públics
                </h3>
                <p className="text-foreground-muted leading-relaxed">
                  ~1,7 milions de contractes públics (2015–2026) importats via SODA API
                  (dataset <code className="text-xs glass-subtle px-1 py-0.5 rounded">ybgg-dgi6</code>,
                  la mateixa font que{" "}
                  <a href="https://contractes.cat" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline underline-offset-2">contractes.cat</a>).
                  Inclou CIF adjudicatari, tipus de contracte, procediment d&apos;adjudicació,
                  número de lot, i import sense IVA. Els contractes amb múltiples lots es
                  desglossen per lot individual. Es mantenen en una taula separada (<code className="text-xs glass-subtle px-1 py-0.5 rounded">contracts</code>)
                  i <strong>no afecten la puntuació Menjometre</strong>, pero s&apos;utilitzen per a
                  l&apos;anàlisi de risc contractual i el càlcul de fons públics totals.
                </p>
              </div>
            </div>
          </section>

          {/* Reconciliation */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Reconciliació de dades
            </h2>

            <div className="space-y-3 text-foreground-muted leading-relaxed">
              <div>
                <strong className="text-foreground">RAISC vs BDNS:</strong>{" "}
                141.000 registres de BDNS que duplicaven entrades del RAISC (mateix
                codi BDNS + entitat) estan marcats com a <em>superseded</em> i exclosos
                de tots els càlculs. El RAISC es la font autoritativa: quan existeix al RAISC,
                el registre BDNS equivalent queda invalidat.
              </div>
              <div>
                <strong className="text-foreground">Bandera <code className="text-xs glass-subtle px-1 py-0.5 rounded">superseded</code>:</strong>{" "}
                Indica que un registre ha estat substituït per una entrada d&apos;una font
                de major qualitat. Els registres marcats com a superseded no computen en
                imports totals, comptatges de subvencions, ni puntuació. Això evita
                dobles comptabilitzacions.
              </div>
              <div>
                <strong className="text-foreground">Fons públics totals:</strong>{" "}
                El camp <code className="text-xs glass-subtle px-1 py-0.5 rounded">total_public_funds</code> combina
                subvencions (no superseded) + contractes per entitat, oferint el quadre
                complet de finançament públic rebut.
              </div>
            </div>
          </section>

          {/* Aggregation Pipeline */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Pipeline d&apos;agregació
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              Els totals per entitat es calculen exclusivament sobre subvencions no
              superseded. L&apos;agregació es fa directament en SQL per rendiment
              (segonds vs minuts amb PostgREST). El procés:
            </p>
            <ol className="list-decimal list-inside space-y-2 mt-3 ml-2 text-foreground-muted leading-relaxed">
              <li>
                <strong>Subvencions:</strong> SUM/COUNT agrupat per <code className="text-xs glass-subtle px-1 py-0.5 rounded">entity_id</code> (clau canònica),
                excloent registres <code className="text-xs glass-subtle px-1 py-0.5 rounded">superseded = true</code>.
              </li>
              <li>
                <strong>Contractes:</strong> SUM/COUNT agrupat per <code className="text-xs glass-subtle px-1 py-0.5 rounded">entity_id</code> des
                de la taula <code className="text-xs glass-subtle px-1 py-0.5 rounded">contracts</code>.
              </li>
              <li>
                <strong>Combinació:</strong> <code className="text-xs glass-subtle px-1 py-0.5 rounded">total_public_funds</code> =
                total subvencions + total contractes.
              </li>
              <li>
                <strong>Vista materialitzada:</strong> <code className="text-xs glass-subtle px-1 py-0.5 rounded">homepage_stats_mv</code> es
                refresca per servir estadístiques de la pàgina principal en &lt;100ms.
              </li>
            </ol>
          </section>

          {/* Entity Normalization */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Normalització d&apos;entitats
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              Les entitats s&apos;identifiquen mitjançant un procés de normalització en múltiples passos:
            </p>

            <div className="space-y-3 mt-4 text-foreground-muted leading-relaxed">
              <div>
                <strong className="text-foreground">Generació del slug:</strong>{" "}
                El nom de l&apos;entitat es converteix a majúscules, s&apos;eliminen diacrítics
                (descomposició NFD), s&apos;estandarditzen sufixos corporatius (S.A.→SA, S.L.→SL,
                S.C.C.L.→SCCL), i es reemplacen caràcters no alfanumèrics per guions.
              </div>
              <div>
                <strong className="text-foreground">Resolució d&apos;identitat:</strong>{" "}
                CIF com a identificador primari (estable entre variacions de nom); slug com a
                fallback quan no hi ha CIF disponible. Les joins internes utilitzen{" "}
                <code className="text-xs glass-subtle px-1 py-0.5 rounded">entity_id</code> com a clau canònica.
              </div>
              <div>
                <strong className="text-foreground">Beneficiaris no publicables:</strong>{" "}
                Entitats anonimitzades creades per departament amb{" "}
                <code className="text-xs glass-subtle px-1 py-0.5 rounded">is_anonymized = true</code>.
              </div>
              <div>
                <strong className="text-foreground">Parsing del BDNS:</strong>{" "}
                El camp <code className="text-xs glass-subtle px-1 py-0.5 rounded">beneficiario</code> del BDNS
                conté &quot;NIF/CIF NOM ENTITAT&quot; concatenat. Es separa via regex i el CIF
                es valida contra patrons espanyols (CIF:{" "}
                <code className="text-xs glass-subtle px-1 py-0.5 rounded">[A-Z]\d&#123;7,8&#125;[A-Z0-9]?</code>,
                NIF: <code className="text-xs glass-subtle px-1 py-0.5 rounded">\d&#123;8&#125;[A-Z]</code>).
              </div>
            </div>
          </section>

          {/* Deduplication */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Deduplicació
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              Cada font de dades té la seva pròpia estratègia de deduplicació, organitzada
              jeràrquicament:
            </p>

            <div className="space-y-3 mt-4 text-foreground-muted leading-relaxed">
              <div>
                <strong className="text-foreground">RAISC:</strong>{" "}
                Unicitat per <code className="text-xs glass-subtle px-1 py-0.5 rounded">raisc_clau</code> — prevé
                la reimportació del mateix registre SODA.
              </div>
              <div>
                <strong className="text-foreground">BDNS:</strong>{" "}
                Deduplicació en memòria sobre la combinació{" "}
                <code className="text-xs glass-subtle px-1 py-0.5 rounded">entity_slug|bdns_code|amount|department</code>.
              </div>
              <div>
                <strong className="text-foreground">RAISC↔BDNS:</strong>{" "}
                La reconciliació marca els registres BDNS com a{" "}
                <code className="text-xs glass-subtle px-1 py-0.5 rounded">superseded</code> quan el
                mateix <code className="text-xs glass-subtle px-1 py-0.5 rounded">bdns_code</code> +{" "}
                <code className="text-xs glass-subtle px-1 py-0.5 rounded">entity_id</code> existeix al RAISC.
              </div>
              <div>
                <strong className="text-foreground">Contractes:</strong>{" "}
                Deduplicació a dos nivells — primer per CIF:{" "}
                <code className="text-xs glass-subtle px-1 py-0.5 rounded">(codi_expedient, cif, lot_number)</code> quan
                el CIF és disponible; fallback per slug:{" "}
                <code className="text-xs glass-subtle px-1 py-0.5 rounded">(codi_expedient, entity_slug, lot_number)</code>.
                A més, els registres resum (sense número de lot) s&apos;eliminen quan el
                mateix expedient té registres específics per lot.
              </div>
              <div>
                <strong className="text-foreground">Entitats:</strong>{" "}
                Constraint UNIQUE sobre CIF (primari) i sobre slug (secundari).
              </div>
            </div>
          </section>

          {/* Data Validation */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Validació de dades
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              Regles de validació aplicades durant la importació:
            </p>
            <ul className="list-disc list-inside space-y-2 mt-3 ml-2 text-foreground-muted leading-relaxed">
              <li>Imports ≤ 0 EUR → registre descartat</li>
              <li>RAISC: anys &lt; 2016 o &gt; 2030 → subvenció descartada</li>
              <li>CIF amb menys de 6 caràcters → tractat com a nul</li>
              <li>Contractes: han de tenir almenys un camp d&apos;import (sense IVA o amb IVA)</li>
            </ul>
          </section>

          {/* Purpose Hierarchy */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Jerarquia de finalitats
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              Les subvencions es classifiquen segons una jerarquia de finalitats a 3 nivells:
            </p>
            <ul className="list-disc list-inside space-y-2 mt-3 ml-2 text-foreground-muted leading-relaxed">
              <li>
                <strong>L0</strong> — <code className="text-xs glass-subtle px-1 py-0.5 rounded">finalitat_publica</code>:{" "}
                Resultat públic (p.ex. &quot;Educació&quot;)
              </li>
              <li>
                <strong>L1</strong> — <code className="text-xs glass-subtle px-1 py-0.5 rounded">finalitat_rais</code>:{" "}
                16 categories netes del RAISC — <strong>utilitzada per al càlcul de dominància</strong>
              </li>
              <li>
                <strong>L2</strong> — <code className="text-xs glass-subtle px-1 py-0.5 rounded">subfinalitat</code>:{" "}
                Sub-categoria específica
              </li>
            </ul>
            <p className="text-foreground-muted leading-relaxed mt-3">
              El BDNS utilitza <code className="text-xs glass-subtle px-1 py-0.5 rounded">convocatoria</code> (nom
              de la convocatòria) com a finalitat. Quan{" "}
              <code className="text-xs glass-subtle px-1 py-0.5 rounded">finalitat_rais</code> no està disponible,
              s&apos;utilitza el camp genèric <code className="text-xs glass-subtle px-1 py-0.5 rounded">purpose</code>.
            </p>
          </section>

          {/* Geographic Data */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Dades geogràfiques
            </h2>
            <div className="space-y-3 text-foreground-muted leading-relaxed">
              <div>
                <strong className="text-foreground">Font:</strong>{" "}
                El RAISC proveeix el camp <code className="text-xs glass-subtle px-1 py-0.5 rounded">codi_territorial</code> (p.ex.
                &quot;13_08&quot;), mapejat a comarca, província i vegueria via la
                taula <code className="text-xs glass-subtle px-1 py-0.5 rounded">territorial_mapping</code> (42
                comarques + 4 províncies).
              </div>
              <div>
                <strong className="text-foreground">Cobertura:</strong>{" "}
                El BDNS no té geografia; els contractes tampoc. Les entitats hereten
                la geografia dels seus registres RAISC.
              </div>
            </div>
          </section>

          {/* Entity vs Person */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Classificació: entitats vs persones físiques
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              El RAISC identifica els beneficiaris amb codi de tipologia. Els codis <strong>PFA</strong>{" "}
              (Persona Fisica Autonoma) corresponen a persones fisiques: ~41.000 beneficiaris
              amb ~3.160M EUR en subvencions.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              Aquestes persones estan <strong>separades del ranking principal</strong> i son
              accessibles al tab &quot;Persones Fisiques&quot;. El ranking per defecte mostra
              només entitats jurídiques (associacions, fundacions, empreses, administracions).
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              Les ~256.000 entitats que provenen exclusivament de BDNS (sense codi de tipologia
              RAISC) es tracten com a entitats jurídiques, ja que el BDNS cobreix principalment
              ajuntaments, empreses i fundacions.
            </p>
          </section>

          {/* Categories */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Etiquetes i categories
            </h2>

            <div className="space-y-3 text-foreground-muted leading-relaxed">
              <div>
                <strong className="text-foreground">Tercer Sector:</strong>{" "}
                Classificació en 3 capes amb prioritat decreixent:
                <ol className="list-decimal list-inside mt-2 ml-4 space-y-1 text-sm">
                  <li>
                    <strong>Registres oficials</strong> (creuament per CIF): empreses d&apos;inserció
                    (dataset <code className="text-xs glass-subtle px-1 py-0.5 rounded">d9jt-yqkn</code>),
                    centres especials de treball (<code className="text-xs glass-subtle px-1 py-0.5 rounded">pr46-nkms</code>),
                    entitats jurídiques socials (<code className="text-xs glass-subtle px-1 py-0.5 rounded">y6fz-g3ff</code>,
                    filtrat per classificació + tipus d&apos;entitat).
                  </li>
                  <li>
                    <strong>Heurística CIF:</strong>{" "}
                    <code className="text-xs glass-subtle px-1 py-0.5 rounded">beneficiary_type = &quot;JSA&quot;</code> (associacions),
                    excloent entitats públiques (CIF prefix P/Q/S, nom conté AJUNTAMENT,
                    DIPUTACIÓ, etc.).
                  </li>
                  <li>
                    <strong>Detecció per paraules clau</strong> al nom de l&apos;entitat.
                  </li>
                </ol>
                La capa 1 mai és sobreescrita per la 2 o la 3.
              </div>
              <div>
                <strong className="text-foreground">Premsa:</strong>{" "}
                Entitats i subvencions vinculades a mitjans de comunicació, identificades
                per 82 patrons de nom d&apos;entitat (p.ex. &quot;DIARI&quot;, &quot;RÀDIO&quot;,
                &quot;TELEVISIÓ&quot;, &quot;EDITORIAL&quot;) i 13 paraules clau de finalitat de subvenció
                (p.ex. &quot;comunicació&quot;, &quot;premsa&quot;, &quot;publicitat institucional&quot;).
              </div>
              <div>
                <strong className="text-foreground">Fundacions:</strong>{" "}
                Entitats amb &quot;FUNDACI&quot; al nom oficial.
              </div>
              <div>
                <strong className="text-foreground">Observatoris:</strong>{" "}
                Entitats amb &quot;OBSERVATORI&quot; al nom oficial.
              </div>
            </div>
          </section>

          {/* Contracts Risk Analysis */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Patrons contractuals
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              A partir de les dades de contractació pública, es calculen indicadors de risc
              que no formen part de la puntuació Menjometre pero s&apos;exposen a la
              fitxa de cada entitat:
            </p>

            <div className="space-y-3 mt-4 text-foreground-muted leading-relaxed">
              <div>
                <strong className="text-foreground">Adjudicació directa (sole-source):</strong>{" "}
                Contractes amb un sol licitador (<code className="text-xs glass-subtle px-1 py-0.5 rounded">num_bidders = 1</code>),
                disponible per ~388.000 contractes. També s&apos;identifiquen mitjançant el tipus
                de procediment: <em>Contracte menor</em> i <em>Negociat sense publicitat</em>.
                Quan la mateixa entitat + òrgan acumula 3 o més contractes amb un sol
                licitador, es nota com a patró de repetició.
              </div>
              <div>
                <strong className="text-foreground">Fragmentació (fraccionament):</strong>{" "}
                Contractes en el rang 14.900–15.000 EUR (just sota el llindar de
                licitació pública obligatòria de 15.000 EUR sense IVA, segons l&apos;article
                118.1 de la LCSP — Llei 9/2017). Quan un òrgan contractant adjudica
                3 o més contractes en aquest rang a la mateixa entitat, es marca com a
                risc de fraccionament. Les entitats s&apos;ordenen per nombre absolut de
                contractes propers al llindar. L&apos;indicador es calculat, no prové
                directament del SODA.
              </div>
              <div>
                <strong className="text-foreground">Finançadors compartits:</strong>{" "}
                Identifica òrgans de la Generalitat que atorguen tant subvencions com
                contractes a la mateixa entitat, permetent visualitzar la relació
                financera completa entre administració i beneficiari.
              </div>
            </div>

            <p className="text-foreground-muted leading-relaxed mt-4 text-sm">
              <strong className="text-foreground">Mètriques dinàmiques:</strong>{" "}
              Les mètriques de competència contractual (<code className="text-xs glass-subtle px-1 py-0.5 rounded">sole_source_pct</code>,{" "}
              <code className="text-xs glass-subtle px-1 py-0.5 rounded">fragmentation_count</code>, etc.) es calculen
              dinàmicament via la funció RPC <code className="text-xs glass-subtle px-1 py-0.5 rounded">get_contract_competition_stats</code> en
              temps de lectura a les fitxes d&apos;entitat, garantint valors sempre actuals
              sense necessitat de re-executar scripts d&apos;anàlisi.
            </p>
          </section>

          {/* Network / Xarxa */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Xarxa de connexions
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              La secció <strong>Xarxa</strong> identifica persones vinculades a múltiples
              entitats receptores de subvencions. Les connexions es calculen a partir dels
              càrrecs declarats per les entitats, obtinguts del{" "}
              <strong>Registre d&apos;Entitats de Catalunya</strong> (dataset obert de{" "}
              <em>Dades Obertes de Catalunya</em>) i del <strong>BORME</strong> (Boletín
              Oficial del Registro Mercantil). S&apos;hi inclouen càrrecs de patronat,
              junta directiva, secretari, tresorer i similars — aproximadament 37.000
              entitats estan enriquides amb aquesta informació.
            </p>

            <div className="space-y-3 mt-4 text-foreground-muted leading-relaxed">
              <div>
                <strong className="text-foreground">Persones compartides:</strong>{" "}
                Quan el mateix nom apareix com a càrrec a dues o més entitats diferents,
                es crea una connexió de tipus &quot;persona compartida&quot;. Això permet
                visualitzar xarxes de govern comú entre entitats.
              </div>
              <div>
                <strong className="text-foreground">Filtre institucional:</strong>{" "}
                Els patronats sovint inclouen institucions com a membres (p.ex. &quot;Vocal:
                Generalitat de Catalunya&quot;). Aquestes entitats institucionals es filtren
                automàticament i no apareixen com a persones. El filtre exclou noms que
                comencen per patrons institucionals reconeguts: Generalitat, Ajuntament,
                Diputació, Universitat, Fundació, Associació, Federació, Consorci,
                Institut, Patronat, entre d&apos;altres.
              </div>
              <div>
                <strong className="text-foreground">Filtres addicionals:</strong>{" "}
                Noms amb menys de 5 caràcters després de normalitzar es descarten
                per evitar coincidències espúries (p.ex. inicials). Noms que
                apareixen a més de 10 entitats es descarten per evitar falsos
                positius per homonímia.
              </div>
            </div>

            <div className="mt-4 p-3 glass-subtle rounded-lg">
              <strong className="text-foreground text-sm">Per què una persona pot no aparèixer?</strong>
              <ul className="list-disc list-inside space-y-1 mt-2 text-foreground-muted text-sm leading-relaxed">
                <li>
                  L&apos;entitat relacionada no figura al Registre d&apos;Entitats de Catalunya
                  (~300.000 entitats no tenen dades de càrrecs disponibles).
                </li>
                <li>
                  El nom de la persona té menys de 5 caràcters després de normalitzar.
                </li>
                <li>
                  El nom apareix a més de 10 entitats — es descarta per possible homonímia.
                </li>
                <li>
                  El nom coincideix amb un patró institucional (Generalitat, Ajuntament, etc.)
                  i es filtra automàticament.
                </li>
                <li>
                  La persona només apareix a 1 entitat — cal aparèixer a 2 o més per
                  generar una connexió de xarxa.
                </li>
                <li>
                  Les dades del registre poden estar desactualitzades respecte la realitat
                  actual de l&apos;entitat.
                </li>
              </ul>
            </div>

            <p className="text-foreground-muted leading-relaxed mt-3 text-xs">
              Nota: Persones amb el mateix nom a diferents entitats poden no ser la mateixa
              persona física si no comparteixen CIF d&apos;entitat. Les dades provenen de
              declaracions de les pròpies entitats i poden estar desactualitzades.
            </p>
          </section>

          {/* Enrichment */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Enriquiment de dades
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              Les fitxes d&apos;entitat s&apos;enriqueixen amb informació addicional
              obtinguda exclusivament de <strong>fonts públiques</strong>. El procés
              d&apos;enriquiment utilitza:
            </p>
            <ul className="list-disc list-inside space-y-1 mt-2 ml-2 text-foreground-muted leading-relaxed">
              <li>
                <strong>Registres oficials:</strong> Registre d&apos;Entitats de la
                Generalitat, portal de transparència, registres mercantils i de fundacions.
              </li>
              <li>
                <strong>Cerca web automatitzada:</strong> SerperAPI per localitzar informació
                pública sobre càrrecs directius, retribucions declarades i perfils institucionals.
              </li>
              <li>
                <strong>Classificació amb IA:</strong> GPT-4o per estructurar i classificar
                la informació obtinguda (noms de càrrecs, tipologia d&apos;entitat, sector
                d&apos;activitat) a partir de fonts públiques ja existents.
              </li>
            </ul>
            <p className="text-foreground-muted leading-relaxed mt-3">
              Cap dada privada o confidencial s&apos;utilitza en cap moment. Tota la informació
              prové de fonts accessibles públicament. El procés d&apos;enriquiment pot contenir
              errors de classificació o informació desactualitzada.
            </p>
          </section>

          {/* Scoring Algorithm */}
          <section id="algorisme">
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Algorisme de puntuació (Menjometre Score)
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              El score es compon de 4 indicadors base, cadascun valorat de 0 a 100.
              Només es puntuen entitats amb un mínim de <strong>3 subvencions</strong> i{" "}
              <strong>5.000 EUR totals</strong>. Per sota d&apos;aquest llindar, score = 0.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              Quan existeixen dades de transparència (registre oficial, comptes anuals,
              dependència de subvencions), s&apos;afegeix un 5è component (transparència)
              i es calcula la mitjana de 5 (20% cadascun). Sense transparència, es la
              mitjana de 4 (25% cadascun). Així, les entitats no es penalitzen per la
              falta de dades de transparència.
            </p>
          </section>

          <section>
            <h3 className="font-heading text-lg font-bold text-foreground mb-2">
              1. Volum Total
            </h3>
            <p className="text-foreground-muted leading-relaxed">
              Percentil de l&apos;import total rebut respecte a totes les entitats.
              Una entitat al percentil 95 rep score 95.
            </p>
            <code className="block glass-subtle p-3 rounded-xl text-sm mt-2 text-foreground-muted font-mono">
              score_volume = percentile_rank(total_amount) × 100
            </code>
          </section>

          <section>
            <h3 className="font-heading text-lg font-bold text-foreground mb-2">
              2. Concentració Departamental
            </h3>
            <p className="text-foreground-muted leading-relaxed">
              Índex Herfindahl-Hirschman (HHI) de la distribució per
              departaments. Si tots els diners venen d&apos;un sol departament, HHI
              = 1 (score 100). Si es diversificat, HHI tendeix a 0.
            </p>
            <code className="block glass-subtle p-3 rounded-xl text-sm mt-2 text-foreground-muted font-mono">
              shares = [import_dept_i / total_amount]
              <br />
              hhi = sum(share^2)
              <br />
              score_concentration = hhi × 100
            </code>
          </section>

          <section>
            <h3 className="font-heading text-lg font-bold text-foreground mb-2">
              3. Recurrència
            </h3>
            <p className="text-foreground-muted leading-relaxed">
              Anys consecutius màxims rebent subvencions dividit pels anys
              possibles. 10 anys seguits sense interrupció = 100. Entitats amb
              només 1 any = 0 (no significatiu).
            </p>
            <code className="block glass-subtle p-3 rounded-xl text-sm mt-2 text-foreground-muted font-mono">
              score_recurrence = max_consecutive_years / (last_year -
              first_year + 1) × 100
            </code>
          </section>

          <section>
            <h3 className="font-heading text-lg font-bold text-foreground mb-2">
              4. Dominància per Finalitat
            </h3>
            <p className="text-foreground-muted leading-relaxed">
              Quota màxima de l&apos;entitat en qualsevol finalitat. S&apos;utilitzen les 16
              categories de <code className="text-xs glass-subtle px-1 py-0.5 rounded">finalitat_rais</code> del
              RAISC com a taxonomia primària; quan no disponible, es fa servir el
              camp <code className="text-xs glass-subtle px-1 py-0.5 rounded">purpose</code> genèric.
              Només es consideren finalitats amb un total superior a 100.000 EUR
              (llindar de materialitat). Si una entitat acapara el 40% d&apos;una
              finalitat = score 40.
            </p>
            <code className="block glass-subtle p-3 rounded-xl text-sm mt-2 text-foreground-muted font-mono">
              score_dominance = max(entity_amount_in_purpose /
              total_purpose_amount) × 100
            </code>
          </section>

          <section>
            <h3 className="font-heading text-lg font-bold text-foreground mb-2">
              5. Transparència (opcional)
            </h3>
            <p className="text-foreground-muted leading-relaxed">
              Disponible per ~53.000 entitats inscrites al registre d&apos;entitats
              de la Generalitat. Combina: presència al registre oficial, comptes anuals
              dipositats, i percentatge de dependència de subvencions. Un score alt
              indica manca de transparència (no inscrita, sense comptes, alta dependència).
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              Quan no hi ha dades de transparència, aquest component s&apos;omet i la
              puntuació es calcula amb els 4 components restants (25% cadascun), sense
              penalitzar l&apos;entitat.
            </p>
          </section>

          {/* Score Categories */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Categories de score
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: "Baix", range: "0-25", color: "border-green-500/30 bg-green-500/5 text-green-700" },
                { label: "Moderat", range: "26-50", color: "border-yellow-500/30 bg-yellow-500/5 text-yellow-700" },
                { label: "Alt", range: "51-75", color: "border-orange-500/30 bg-orange-500/5 text-orange-700" },
                { label: "Molt alt", range: "76-100", color: "border-red-500/30 bg-red-500/5 text-red-700" },
              ].map((cat) => (
                <div
                  key={cat.label}
                  className={`glass-subtle border-t-2 p-3 text-center text-sm ${cat.color}`}
                >
                  <div className="font-bold">{cat.label}</div>
                  <div className="text-xs opacity-70">{cat.range}</div>
                </div>
              ))}
            </div>
          </section>

          {/* Public admins as beneficiaries */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Administracions com a beneficiaries
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              Les bases de dades de subvencions (BDNS i RAISC) inclouen transferencies entre
              administracions publiques. Per exemple, l&apos;Estat transfereix fons a les
              comunitats autonomes, diputacions i ajuntaments. Aixo fa que la Generalitat
              de Catalunya aparegui com una de les principals receptores de subvencions,
              ja que rep fons estatals que despres redistribueix al territori catala.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              Aixo no es una anomalia sino el funcionament normal del sistema de
              financament autonomic. Per facilitar l&apos;analisi, hem afegit el tab
              &ldquo;Administracions&rdquo; a la pagina de subvencions, que permet
              filtrar i comparar exclusivament entitats publiques.
            </p>
          </section>

          {/* About dates */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Sobre les dates
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              El camp &ldquo;Data concessio&rdquo; que es mostra a les fitxes d&apos;entitat
              correspon a la <strong>data de concessio oficial</strong> de la subvencio,
              es a dir, quan l&apos;organ competent va aprovar formalment l&apos;atorgament.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              Aquesta data <strong>no es la data de pagament</strong> (quan els fons es van
              transferir efectivament) ni la <strong>data de justificacio</strong> (quan
              l&apos;entitat va demostrar l&apos;us correcte dels fons). El proces complet
              sol seguir l&apos;ordre: concessio → pagament → justificacio, amb mesos
              o fins i tot anys de diferencia entre cada fase.
            </p>
          </section>

          {/* Score limitations */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Limitacions del score
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              L&apos;algorisme de puntuacio aplica els mateixos criteris a totes les entitats
              independentment de la seva mida o tipologia. Aixo vol dir que un ajuntament
              gran i una associacio petita es comparen amb el mateix barem.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              Recomanem comparar entitats dins de la mateixa categoria per obtenir una
              visio mes significativa. Utilitzeu els tabs de filtratge (&ldquo;Administracions&rdquo;,
              &ldquo;Tercer Sector&rdquo;, &ldquo;Fundacions&rdquo;, etc.) a la pagina
              de subvencions per comparar entitats de naturalesa similar.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              Una puntuacio alta no implica cap irregularitat. Simplement indica que
              l&apos;entitat presenta patrons estadistics (volum, concentracio, recurrencia
              o dominancia) que la situen per sobre de la mitjana en un o mes indicadors.
            </p>
          </section>

          {/* Equivalencies */}
          <section id="equivalencies">
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Equivalències orientatives
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              Per facilitar la comprensió dels imports, mostrem equivalències
              orientatives basades en costos mitjans estimats de fonts oficials.
              Aquestes xifres son aproximacions d&apos;ordre de magnitud i no
              representen costos exactes.
            </p>

            <div className="mt-4 space-y-3">
              <h3 className="font-heading text-base font-bold text-foreground">
                Personal (serveis directes)
              </h3>
              <ul className="text-foreground-muted text-sm leading-relaxed list-disc list-inside space-y-2">
                <li><strong>Abonament T-jove anual: 176 EUR</strong> — ATM, 44€/trimestre × 4.</li>
                <li><strong>Lot de llibres de text: 300 EUR</strong> — Mitjana editorials 2024-2025.</li>
                <li><strong>Menjador escolar/any (per nen): 1.320 EUR</strong> — DOGC, 7,54€/dia × 175 dies lectius.</li>
                <li>
                  <strong>Beca universitària completa: 6.000 EUR/any</strong> —
                  Beca general MEC amb component de residència (~6.400 EUR).{" "}
                  <a href="https://www.becaseducacion.gob.es/becas-y-ayudas/universidad-grado-master/tipos-de-becas.html" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline">Font</a>
                </li>
                <li><strong>Llar d&apos;infants/any: 9.000 EUR</strong> — Ajuntament de Barcelona, preu públic 2024-2025.</li>
              </ul>

              <h3 className="font-heading text-base font-bold text-foreground">
                Professional (salaris públics amb SS)
              </h3>
              <ul className="text-foreground-muted text-sm leading-relaxed list-disc list-inside space-y-2">
                <li>
                  <strong>Plaça de residència: 24.000 EUR/any</strong> — Preu
                  públic de referència Generalitat: 2.002 EUR/mes.{" "}
                  <a href="https://govern.cat/salapremsa/notes-premsa/548263/govern-obre-prestacions-publiques-residencia-gent-gran-tota-ciutadania" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline">Font</a>
                </li>
                <li>
                  <strong>Infermer/a: 35.000 EUR/any</strong> — III Acord ICS 2024,
                  mínim establert per DUI.{" "}
                  <a href="https://ics.gencat.cat/web/.content/Documents/transparencia/personal/Llibre-de-retribucions-2024-2_AB.pdf" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline">Font</a>
                </li>
                <li>
                  <strong>Mestre d&apos;escola: 42.000 EUR/any</strong> — Dept. Educació 2024, brut + SS inclosa.{" "}
                  <a href="https://educacio.gencat.cat/ca/arees-actuacio/professors/retribucions/taules-retribucio/" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline">Font</a>
                </li>
                <li><strong>Mosso d&apos;Esquadra: 45.000 EUR/any</strong> — Pressupostos Generalitat 2024, brut + SS.</li>
                <li><strong>Bomber: 48.000 EUR/any</strong> — Pressupostos Generalitat 2024, brut + SS.</li>
                <li>
                  <strong>Metge especialista: 55.000 EUR/any</strong> — Llibre de
                  Retribucions ICS 2024 (rang 48-60K).{" "}
                  <a href="https://ics.gencat.cat/web/.content/Documents/transparencia/personal/Llibre-de-retribucions-2024-2_AB.pdf" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline">Font</a>
                </li>
              </ul>

              <h3 className="font-heading text-base font-bold text-foreground">
                Infraestructura i equipament
              </h3>
              <ul className="text-foreground-muted text-sm leading-relaxed list-disc list-inside space-y-2">
                <li><strong>Instal·lació solar (30kWp): 45.000 EUR</strong> — ICAEN, 1.500€/kWp.</li>
                <li><strong>Parc infantil municipal: 120.000 EUR</strong> — Cost mitja parc nou (100-150K).</li>
                <li>
                  <strong>Habitatge social (HPO): 180.000 EUR</strong> — Preus
                  màxims Agència Habitatge (~2.500 EUR/m&sup2; × 70m&sup2;).{" "}
                  <a href="https://habitatge.gencat.cat/ca/ambits/preus-ingressos-i-zones/preus-maxims-de-venda-i-renda-dels-habitatges-protegits/habitatges-nous/" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline">Font</a>
                </li>
                <li><strong>Km de carril bici urbà: 200.000 EUR</strong> — Mitjana licitacions municipals 2024.</li>
                <li>
                  <strong>Ambulància SVA: 250.000 EUR</strong> — Licitació 2025,
                  rang 230-278K.{" "}
                  <a href="https://www.boe.es/diario_boe/txt.php?id=BOE-B-2025-46241" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline">Font (BOE)</a>
                </li>
                <li><strong>Renovació d&apos;escola: 620.000 EUR</strong> — Barcelona 2025, 64,4M/104 escoles.</li>
                <li>
                  <strong>Ressonància magnètica 3T: 1.500.000 EUR</strong> —
                  Licitació Hospital Clínic Barcelona: 1,57M IVA inclòs.{" "}
                  <a href="https://www.boe.es/diario_boe/txt.php?id=BOE-B-2017-38497" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline">Font (BOE)</a>
                </li>
                <li>
                  <strong>Escola pública nova (CEIP): 5.500.000 EUR</strong> —
                  Mitjana 21 construccions noves Generalitat 2023.{" "}
                  <a href="https://govern.cat/salapremsa/notes-premsa/350826/govern-aprova-lencarrec-27-construccions-escolars-valor-1047-milions-deuros" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline">Font</a>
                </li>
              </ul>
            </div>

            <p className="text-foreground-muted leading-relaxed mt-4">
              Es mostren 3 equivalències seleccionades aleatòriament entre les
              adequades per l&apos;escala de l&apos;import, garantint diversitat
              de categories (personal, professional, infraestructura). La
              comparativa de la targeta compartible és sempre determinista.
            </p>
          </section>

          {/* Disclaimers */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Disclaimers
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              L&apos;objectiu del Menjometre Score és ajudar ciutadans i periodistes a identificar
              patrons estadístics que mereixen atenció pública. La majoria de subvencions són
              legítimes i necessàries. Una puntuació alta identifica concentració, recurrència o
              dominància — no irregularitat.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              Tot el codi és obert i auditable. Les dades es reprodueixen sense
              modificació des de les fonts oficials (RAISC, BDNS i Dades Obertes de Catalunya).
            </p>
          </section>

          {/* Source Code */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Codi font
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              Projecte open source. Inspirat per la feina de{" "}
              <a href="https://subvencions.cat" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline underline-offset-2">subvencions.cat</a>
              {" "}i{" "}
              <a href="https://contractes.cat" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline underline-offset-2">contractes.cat</a>
              {" "}de{" "}
              <a href="https://x.com/gmnzgerard" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline underline-offset-2">Gerard Giménez Adsuar</a>,
              que va obrir el camí fent accessibles les dades obertes de subvencions i
              contractes públics a Catalunya.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              Aquesta web ha estat creada al 100% amb IA a instrucció de{" "}
              <a href="https://segellfosc.com" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light">Segell Fosc</a>
              {" "}&mdash; &ldquo;Vanitas delenda est&rdquo;.
            </p>
            <a
              href="https://gitlab.com/menjometre/menjometre"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:text-primary-light"
            >
              gitlab.com/menjometre/menjometre →
            </a>
          </section>

          {/* Contribute */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Contribueix
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              Menjometre és un projecte obert. Si tens suggeriments, has detectat
              un error a les dades, o vols proposar una millora, obre un{" "}
              <em>issue</em> al nostre repositori:
            </p>
            <a
              href="https://gitlab.com/menjometre/menjometre/-/issues/new"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 mt-3 px-4 py-2 glass-subtle text-primary hover:text-primary-light font-medium rounded-xl transition-colors"
            >
              Obre un issue a GitLab →
            </a>
          </section>

        </div>
      </main>

      <Footer />
    </div>
  );
}
