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

        <div className="glass p-8 space-y-8">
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
                  pero sense geografia.
                </p>
              </div>

              <div>
                <h3 className="font-heading text-base font-bold text-foreground mb-1">
                  Reconciliació
                </h3>
                <p className="text-foreground-muted leading-relaxed">
                  141.000 registres de BDNS que duplicaven entrades del RAISC (mateix
                  codi BDNS + entitat) estan marcats com a <em>superseded</em> i exclosos
                  de tots els calculs. Aixo evita duplicar imports.
                </p>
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
              Categories
            </h2>

            <div className="space-y-3 text-foreground-muted leading-relaxed">
              <div>
                <strong className="text-foreground">Tercer Sector:</strong>{" "}
                Creuament amb 3 registres oficials de la Generalitat (empreses d&apos;inserció,
                centres especials de treball, entitats jurídiques socials), complementat amb
                heurística per CIF per a entitats amb forma jurídica JSA (associacions).
              </div>
              <div>
                <strong className="text-foreground">Fundacions:</strong>{" "}
                Entitats amb &quot;FUNDACI&quot; al nom oficial.
              </div>
              <div>
                <strong className="text-foreground">Observatoris:</strong>{" "}
                Entitats amb &quot;OBSERVATORI&quot; al nom oficial.
              </div>
              <div>
                <strong className="text-foreground">Premsa:</strong>{" "}
                Entitats i subvencions vinculades a mitjans de comunicació, identificades
                per 82 patrons de nom d&apos;entitat i 13 paraules clau de finalitat de subvenció.
              </div>
            </div>
          </section>

          {/* Network / Xarxa */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Xarxa de connexions
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              La secció <strong>Xarxa</strong> identifica persones vinculades a múltiples
              entitats receptores de subvencions. Les connexions es calculen a partir dels
              càrrecs declarats per les entitats al portal de transparència de Catalunya
              (camps de patronat, junta directiva, etc.).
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
                <strong className="text-foreground">Límits:</strong>{" "}
                Noms que apareixen a més de 10 entitats es descarten per evitar falsos
                positius per homonímia. Noms amb menys de 5 caràcters també es descarten.
              </div>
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
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Algorisme de puntuació (Menjòmetre Score)
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              El score es compon de 4 indicadors base, cadascun valorat de 0 a 100.
              Només es puntuen entitats amb un mínim de 3 subvencions i 5.000 EUR totals.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              Quan existeixen dades de transparència (registre oficial, comptes anuals,
              dependència de subvencions), s&apos;afegeix un 5è component (fiscalització)
              i es calcula la mitjana de 5 (20% cadascun). Sense fiscalització, es la
              mitjana de 4 (25% cadascun).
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
              Quota màxima de l&apos;entitat en qualsevol finalitat (finalitat_rais del RAISC).
              Només es consideren finalitats amb un total superior a 100.000 EUR. Si una
              entitat acapara el 40% d&apos;una finalitat = score 40.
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
              Només disponible per ~53.000 entitats inscrites al registre d&apos;entitats
              de la Generalitat. Combina: presència al registre oficial, comptes anuals
              dipositats, i percentatge de dependència de subvencions. Més alt = més transparent.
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
              L&apos;objectiu del Menjòmetre Score és ajudar ciutadans i periodistes a identificar
              patrons estadístics que mereixen atenció pública. La majoria de subvencions són
              legítimes i necessàries. Una puntuació alta identifica concentració, recurrència o
              dominància — no irregularitat.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              Tot el codi és obert i auditable. Les dades es reprodueixen sense
              modificació des de les fonts oficials (RAISC i BDNS).
            </p>
          </section>

          {/* Source Code */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Codi font
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              Projecte open source. Aquesta web ha estat creada al 100% amb IA a instrucció de{" "}
              <a href="https://segellfosc.com" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light">Segell Fosc</a>
              {" "}&mdash; &ldquo;Vanitas delenda est&rdquo;.
            </p>
            <a
              href="https://github.com/segellfoscIA/menjometre"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:text-primary-light"
            >
              github.com/segellfoscIA/menjometre →
            </a>
          </section>

          {/* FAQ */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Preguntes freqüents
            </h2>

            <div className="space-y-4">
              <div>
                <h3 className="font-heading text-base font-bold text-foreground mb-1">
                  Què és Menjòmetre?
                </h3>
                <p className="text-foreground-muted leading-relaxed">
                  Un observatori analític que combina subvencions i contractes públics per
                  oferir el quadre complet de fons públics per entitat. No és un motor de
                  cerca: detecta patrons de concentració, recurrència i opacitat entre
                  336.000 entitats.
                </p>
              </div>

              <div>
                <h3 className="font-heading text-base font-bold text-foreground mb-1">
                  Quina diferència hi ha amb subvencions.cat i contractes.cat?
                </h3>
                <p className="text-foreground-muted leading-relaxed">
                  <a href="https://subvencions.cat" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline underline-offset-2">subvencions.cat</a>{" "}
                  fa accessibles les dades de subvencions.{" "}
                  <a href="https://contractes.cat" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline underline-offset-2">contractes.cat</a>{" "}
                  fa accessibles les dades de contractes. Cadascú per separat.
                  Menjòmetre combina ambdues fonts i hi afegeix anàlisi de patrons:
                  scoring de 5 components, detecció de fragmentació de contractes,
                  sole-source repetit, i xarxa de connexions entre entitats.
                  Construïm sobre la seva feina.
                </p>
              </div>

              <div>
                <h3 className="font-heading text-base font-bold text-foreground mb-1">
                  D&apos;on surten les dades?
                </h3>
                <p className="text-foreground-muted leading-relaxed">
                  Subvencions: RAISC (Registre d&apos;Ajuts i Subvencions de Catalunya, ~19,5M registres)
                  + BDNS (Base de Datos Nacional de Subvenciones, ~300K registres). Contractes:
                  SODA API de dades obertes de Catalunya (mateixa font que contractes.cat, ~1,7M contractes).
                  Menjòmetre manté una còpia local pròpia de totes les dades.
                </p>
              </div>

              <div>
                <h3 className="font-heading text-base font-bold text-foreground mb-1">
                  Què significa un score alt?
                </h3>
                <p className="text-foreground-muted leading-relaxed">
                  Un score alt indica concentració estadística de subvencions: recurrència temporal,
                  dependència d&apos;un sol departament, dominància en una finalitat concreta, o
                  manca de transparència. No és un judici de valor ni implica cap irregularitat.
                  És una dada que assenyala patrons que mereixen atenció pública.
                </p>
              </div>

              <div>
                <h3 className="font-heading text-base font-bold text-foreground mb-1">
                  El govern va eliminar 1 milió de registres. Els teniu?
                </h3>
                <p className="text-foreground-muted leading-relaxed">
                  Sí. Menjòmetre manté una base de dades local pròpia amb còpia de tots els
                  registres importats. El dret a saber dels ciutadans no depèn d&apos;un
                  interruptor del govern.
                </p>
              </div>
            </div>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
