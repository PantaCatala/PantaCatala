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
          {/* Institutional Callout */}
          <section className="glass-subtle border-l-4 border-primary/40 p-4 sm:p-6 rounded-r-xl">
            <p className="text-foreground leading-relaxed">
              El <em>score</em> Menjometre és un <strong>índex de concentració estadística</strong>.
              Mesura el grau en què una entitat destaca estadísticament per volum de fons
              públic, freqüència de transaccions i posició relativa dins la seva categoria
              temàtica — comparada amb la resta d&apos;entitats del sistema.
            </p>
            <p className="text-foreground leading-relaxed mt-3">
              Un <em>score</em> alt indica que els criteris estadístics aplicats situen l&apos;entitat
              per sobre de la mitjana en un o més eixos. <strong>No indica cap irregularitat,
              mal ús ni valoració moral sobre l&apos;entitat.</strong> Universitats que reben recerca
              any rere any, grans ajuntaments que canalitzen fons cap al territori, o hospitals
              que concentren fons sanitaris obtindran <em>scores</em> alts pels seus patrons
              de recepció de fons públics — patrons completament normals per a entitats d&apos;aquesta naturalesa.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-3 text-sm">
              Tots els indicadors utilitzen <em>percentile rank</em> — la mateixa tècnica
              estadística emprada per les agències de rating, els índexs de transparència
              internacional i les autoritats de competència. Un cop l&apos;entitat supera
              el llindar mínim d&apos;inclusió, la seva posició ve determinada exclusivament
              per la seva posició relativa dins la distribució. Els pesos, llindars i
              qualsevol canvi a l&apos;algorisme es documenten al{" "}
              <a href="https://gitlab.com/menjometre/menjometre#changelog-de-scoring" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline underline-offset-2">changelog del repositori</a>.
              El codi és obert i auditable.
            </p>
          </section>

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
                  però sense geografia. Finestra mòbil de 4 anys (sense dades pre-2022).
                </p>
              </div>

              <div>
                <h3 className="font-heading text-base font-bold text-foreground mb-1">
                  3. Dades Obertes de Catalunya — Contractes públics
                </h3>
                <p className="text-foreground-muted leading-relaxed">
                  ~1,7 milions de contractes públics (2015–2026), la mateixa font que{" "}
                  <a href="https://contractes.cat" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline underline-offset-2">contractes.cat</a>.
                  Inclou CIF adjudicatari, tipus de contracte, procediment d&apos;adjudicació
                  i import sense IVA. S&apos;integren al <em>score</em> Menjometre i al càlcul
                  de fons públics totals.
                </p>
              </div>
            </div>
          </section>

          {/* How data is processed */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Com es processen les dades
            </h2>
            <div className="space-y-3 text-foreground-muted leading-relaxed">
              <p>
                Les dades de les tres fonts es creuen per CIF (identificador fiscal) per
                consolidar tota la informació d&apos;una mateixa entitat en una sola fitxa.
                Quan un registre apareix tant al RAISC com al BDNS, es manté el del RAISC
                (font primària) i el del BDNS es descarta per evitar dobles comptabilitzacions.
              </p>
              <p>
                El camp <strong>fons públics totals</strong> suma subvencions + contractes +
                crèdits ICF per entitat, oferint el quadre complet de fons públics rebut.
                Els crèdits ICF (préstecs reemborsables) es comptabilitzen per separat de les
                subvencions a fons perdut.
              </p>
            </div>
          </section>

          {/* Entity Classification */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Classificació d&apos;entitats
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              Les persones físiques autònomes (~41.000 beneficiaris) estan <strong>separades
              del ranking principal</strong> i son accessibles al tab &ldquo;Persones
              Físiques&rdquo;. El ranking per defecte mostra només entitats jurídiques
              (associacions, fundacions, empreses, administracions).
            </p>
          </section>

          {/* Categories */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Etiquetes i categories
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              Les entitats es classifiquen automàticament en categories mitjançant
              creuament amb registres oficials de la Generalitat i detecció per nom:
              <strong> Tercer Sector</strong> (empreses d&apos;inserció, centres especials de
              treball, entitats socials), <strong>Premsa</strong> (mitjans de comunicació),{" "}
              <strong>Fundacions</strong>, <strong>Observatoris</strong> i{" "}
              <strong>Administracions</strong> (ens públics). Aquestes categories permeten
              filtrar el ranking per comparar entitats de naturalesa similar.
            </p>
          </section>

          {/* Contracts Risk Analysis */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Patrons contractuals
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              A partir de les dades de contractació pública, es calculen indicadors
              estadístics complementaris que no formen part del <em>score</em> Menjometre
              però s&apos;exposen a la fitxa de cada entitat:
            </p>

            <div className="space-y-3 mt-4 text-foreground-muted leading-relaxed">
              <div>
                <strong className="text-foreground">Adjudicació directa:</strong>{" "}
                Contractes amb un sol licitador o amb procediment de tipus{" "}
                <em>Contracte menor</em> o <em>Negociat sense publicitat</em>.
              </div>
              <div>
                <strong className="text-foreground">Fragmentació:</strong>{" "}
                Contractes en el rang 14.900–15.000 EUR, just sota el llindar de
                licitació pública obligatòria de 15.000 EUR sense IVA (article
                118.1 de la LCSP — Llei 9/2017).
              </div>
              <div>
                <strong className="text-foreground">Finançadors compartits:</strong>{" "}
                Òrgans que atorguen tant subvencions com contractes a la mateixa entitat.
              </div>
            </div>
          </section>

          {/* Network / Xarxa */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Xarxa de connexions
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              La secció <strong>Vincles</strong> identifica persones vinculades a múltiples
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

          {/* Scoring Algorithm */}
          <section id="algorisme">
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Algorisme de <em>score</em> (Menjometre Score)
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              El <em>score</em> es compon de <strong>fins a 5 indicadors amb pes igual</strong>, cadascun
              valorat de 0 a 100. Tres indicadors són obligatoris i dos són opcionals
              (s&apos;activen quan l&apos;entitat disposa de dades suficients). Cada component
              actiu rep el mateix pes (1/N), de manera que cap dimensió domina l&apos;índex.
            </p>

            <div className="glass-subtle p-4 rounded-xl mt-4 space-y-2">
              <div className="grid grid-cols-[auto_1fr_auto] gap-x-3 gap-y-1 text-sm">
                <span className="font-bold text-foreground">1.</span>
                <span className="text-foreground">Volum</span>
                <span className="text-primary font-bold text-right">1/N</span>
                <span className="font-bold text-foreground">2.</span>
                <span className="text-foreground">Freqüència</span>
                <span className="text-primary font-bold text-right">1/N</span>
                <span className="font-bold text-foreground">3.</span>
                <span className="text-foreground">Dominància</span>
                <span className="text-primary font-bold text-right">1/N</span>
                <span className="font-bold text-foreground">4.</span>
                <span className="text-foreground">Concurrència <span className="text-foreground-muted text-xs">(opcional)</span></span>
                <span className="text-primary font-bold text-right">1/N</span>
                <span className="font-bold text-foreground">5.</span>
                <span className="text-foreground">Transparència comptable <span className="text-foreground-muted text-xs">(opcional)</span></span>
                <span className="text-primary font-bold text-right">1/N</span>
              </div>
              <p className="text-xs text-foreground-subtle pt-1 border-t border-black/5">
                N = nombre de components actius per a l&apos;entitat (3, 4 o 5 → pesos de 33%, 25% o 20%)
              </p>
            </div>

            <p className="text-foreground-muted leading-relaxed mt-4">
              <strong className="text-foreground">Per què pesos iguals?</strong>{" "}
              L&apos;objectiu de l&apos;algorisme és identificar entitats que concentren
              volums significatius de fons públics de manera recurrent i amb baixa competència
              de mercat. El llindar mínim és de 25.000 EUR en fons públics. Els pesos iguals
              segueixen els estàndards internacionals de composició d&apos;índexs (FMI,{" "}
              <em>Fazekas/CRI Corruption Risk Index</em>) i eviten que una calibració
              arbitrària determini el resultat final.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              Quan un component opcional no aplica (concurrència sense prou contractes,
              o transparència comptable per a entitats no obligades i que no dipositen voluntàriament),
              el pes es redistribueix proporcionalment entre els components actius, sense penalitzar l&apos;entitat.
            </p>
          </section>

          <section>
            <h3 className="font-heading text-lg font-bold text-foreground mb-2">
              1. Volum
            </h3>
            <p className="text-foreground-muted leading-relaxed">
              <strong className="text-foreground">Què mesura:</strong> la posició relativa
              de l&apos;entitat pel total de fons públics rebuts (subvencions + contractes),
              comparada amb totes les entitats.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              <strong className="text-foreground">Per què existeix:</strong> el volum total
              de fons públics és la mètrica més directa per mesurar la magnitud de
              recursos públics canalitzats cap a una entitat.
            </p>
          </section>

          <section>
            <h3 className="font-heading text-lg font-bold text-foreground mb-2">
              2. Freqüència
            </h3>
            <p className="text-foreground-muted leading-relaxed">
              <strong className="text-foreground">Què mesura:</strong> la intensitat de la
              relació amb el sector públic, mesurada com el nombre de transaccions
              (subvencions + contractes) per any d&apos;activitat.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              <strong className="text-foreground">Per què existeix:</strong> una entitat
              que rep desenes o centenars de transaccions públiques cada any manté una
              relació estructural amb l&apos;administració, no puntual. La distribució
              va de menys d&apos;1 transacció/any fins a 500+/any.
            </p>
          </section>

          <section>
            <h3 className="font-heading text-lg font-bold text-foreground mb-2">
              3. Dominància
            </h3>
            <p className="text-foreground-muted leading-relaxed">
              <strong className="text-foreground">Què mesura:</strong> la posició relativa
              de l&apos;entitat dins la seva categoria temàtica principal — com de gran és
              comparada amb les altres entitats que operen en el mateix àmbit.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              <strong className="text-foreground">Per què existeix:</strong> dues entitats
              amb el mateix volum total poden tenir situacions molt diferents: una pot ser
              una de moltes en un àmbit ampli, mentre l&apos;altra pot ser la principal
              receptora en un àmbit reduït. La dominància combina subvencions (per categoria
              de finalitat) i contractes (per codi CPV), ponderada proporcionalment al
              volum de cada font.
            </p>
          </section>

          <section>
            <h3 className="font-heading text-lg font-bold text-foreground mb-2">
              4. Concurrència (opcional)
            </h3>
            <p className="text-foreground-muted leading-relaxed">
              <strong className="text-foreground">Què mesura:</strong> el percentatge d&apos;import
              contractual adjudicat sense competència de mercat — contracte menor, adjudicació
              directa, negociat sense publicitat, o procediment obert amb un sol licitador.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              <strong className="text-foreground">Com es calcula:</strong> cada contracte es classifica
              en tres nivells: <em>competitiu</em> (procediment obert amb 2+ licitadors),{" "}
              <em>no competitiu</em> (contracte menor, adjudicació directa, o sol licitador),
              o <em>desconegut</em> (sense dades suficients). El score és directament el
              percentatge d&apos;import no competitiu sobre el total classificable. Un 89%
              significa que el 89% del volum contractual s&apos;ha adjudicat sense competència.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              <strong className="text-foreground">Referents internacionals:</strong> la classificació
              s&apos;alinea amb l&apos;<em>EC Single Market Scoreboard</em> de la Comissió Europea
              (que marca com a &quot;vermell&quot; entitats amb &gt;20% d&apos;adjudicacions
              amb sol licitador o &gt;10% d&apos;adjudicacions directes) i amb les{" "}
              <em>Red Flags in Public Procurement</em> de l&apos;Open Contracting Partnership.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              <strong className="text-foreground">Per què no aplica a totes les entitats:</strong>{" "}
              s&apos;activa quan l&apos;entitat acumula almenys 25.000 EUR en contractes públics
              amb dades de procediment classificables. La cobertura de dades de nombre de
              licitadors és del 25% global (98% des de 2023). Contractes anteriors a 2023
              amb procediment obert però sense dades de licitadors s&apos;exclouen del càlcul.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              <strong className="text-foreground">Component de fragmentació:</strong> per a entitats
              amb 5 o més contractes a la franja 12.000-15.000 EUR (just sota el llindar
              legal de contracte menor de la LCSP 9/2017), s&apos;aplica un component addicional
              (30% del component de concurrència) que detecta possibles patrons de fraccionament
              contractual.
            </p>
          </section>

          <section>
            <h3 className="font-heading text-lg font-bold text-foreground mb-2">
              5. Transparència comptable (opcional)
            </h3>
            <p className="text-foreground-muted leading-relaxed">
              <strong className="text-foreground">Què mesura:</strong> el dipòsit de comptes
              anuals al Registre d&apos;Entitats Jurídiques de Catalunya (REJC). Es valora
              si l&apos;entitat diposita comptes, amb quina regularitat i si els dipòsits
              estan actualitzats.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              <strong className="text-foreground">Base legal:</strong> l&apos;Art. 322-15 del
              Codi Civil de Catalunya (Llei 4/2008) obliga les associacions declarades
              d&apos;utilitat pública a dipositar comptes al REJC. Les fundacions tenen
              obligació equivalent via el Protectorat. La Llei 19/2014 de transparència
              (Art. 3.4) exigeix obligacions de publicació web per a entitats que rebin
              &gt;100.000 EUR/any en subvencions, però aquesta és una obligació diferent
              del dipòsit al REJC.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              <strong className="text-foreground">Model híbrid:</strong> es penalitza les entitats
              legalment obligades que no dipositen comptes (associacions d&apos;utilitat pública
              i fundacions), i es recompensa les que ho fan voluntàriament. Les entitats sense
              obligació de dipòsit al REJC (cooperatives, consorcis, entitats religioses, empreses)
              no reben puntuació de transparència — el seu <em>score</em> es calcula amb els
              tres components restants.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              <strong className="text-foreground">5 senyals de transparència:</strong>
            </p>
            <ul className="text-foreground-muted text-sm space-y-1 mt-1 ml-4 list-disc">
              <li><strong>Dipòsit de comptes</strong> (35%): l&apos;entitat té algun dipòsit al REJC</li>
              <li><strong>Actualitat</strong> (20%): el darrer dipòsit és recent (≤2 anys de l&apos;última subvenció)</li>
              <li><strong>Cobertura temporal</strong> (25%): proporció d&apos;anys d&apos;activitat amb comptes dipositats</li>
              <li><strong>Registre oficial</strong> (15%): l&apos;entitat consta al REJC</li>
              <li><strong>Compliment ens locals</strong> (5%, opcional): per a ens locals, compliment d&apos;obligacions de tramesa d&apos;informació economicofinancera</li>
            </ul>
            <p className="text-foreground-muted leading-relaxed mt-2 text-xs">
              Font de dades: dataset <em>Comptes de les entitats jurídiques del Registre
              d&apos;entitats de Catalunya</em> (tjhe-8syr) del Portal de Transparència
              de Catalunya.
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
              Les bases de dades de subvencions (BDNS i RAISC) inclouen transferències entre
              administracions públiques. Per exemple, l&apos;Estat transfereix fons a les
              comunitats autònomes, diputacions i ajuntaments. Això fa que la Generalitat
              de Catalunya aparegui com una de les principals receptores de subvencions,
              ja que rep fons estatals que després redistribueix al territori català.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              Això no és una anomalia sinó el funcionament normal del sistema de
              fons públics autonòmic. Per facilitar l&apos;anàlisi, hem afegit el tab
              &ldquo;Administracions&rdquo; a la pàgina de subvencions, que permet
              filtrar i comparar exclusivament entitats públiques.
            </p>
          </section>

          {/* About dates */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Sobre les dates
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              El camp &ldquo;Data concessió&rdquo; que es mostra a les fitxes d&apos;entitat
              correspon a la <strong>data de concessió oficial</strong> de la subvenció,
              és a dir, quan l&apos;òrgan competent va aprovar formalment l&apos;atorgament.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              Aquesta data <strong>no és la data de pagament</strong> (quan els fons es van
              transferir efectivament) ni la <strong>data de justificació</strong> (quan
              l&apos;entitat va demostrar l&apos;ús correcte dels fons). El procés complet
              sol seguir l&apos;ordre: concessió → pagament → justificació, amb mesos
              o fins i tot anys de diferència entre cada fase.
            </p>
          </section>

          {/* Score limitations */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Limitacions del score
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              L&apos;algorisme de <em>score</em> aplica els mateixos criteris a totes les entitats
              independentment de la seva mida o tipologia. Això vol dir que un ajuntament
              gran i una associació petita es comparen amb el mateix barem.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              Recomanem comparar entitats dins de la mateixa categoria per obtenir una
              visió més significativa. Utilitzeu els tabs de filtratge (&ldquo;Administracions&rdquo;,
              &ldquo;Tercer Sector&rdquo;, &ldquo;Fundacions&rdquo;, etc.) a la pàgina
              de subvencions per comparar entitats de naturalesa similar.
            </p>
            <p className="text-foreground-muted leading-relaxed mt-2">
              Un <em>score</em> alt no implica cap irregularitat. Simplement indica que
              l&apos;entitat presenta patrons estadístics (volum, freqüència
              o dominància) que la situen per sobre de la mitjana en un o més indicadors.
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
                Llengua i cultura
              </h3>
              <ul className="text-foreground-muted text-sm leading-relaxed list-disc list-inside space-y-2">
                <li>
                  <strong>Curs nivell C de català: 250 EUR</strong> — CPNL, preus públics 2024-2025.{" "}
                  <a href="https://www.cpnl.cat/cursos-de-catala/preus/" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline">Font</a>
                </li>
                <li>
                  <strong>Doblatge d&apos;una pel·lícula al català: 30.000 EUR</strong> — Tarifes
                  subvencionables ICEC/Dept. Cultura, llargmetratge estàndard.{" "}
                  <a href="https://llengua.gencat.cat/en/detalls/noticia/mes-recursos-que-mai-al-doblatge-i-la-subtitulacio-en-catala" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline">Font</a>
                </li>
                <li>
                  <strong>Professor/a de català/any: 47.000 EUR</strong> — Dept. Educació 2024, brut + SS inclosa.{" "}
                  <a href="https://educacio.gencat.cat/ca/arees-actuacio/professors/retribucions/taules-retribucio/" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline">Font</a>
                </li>
                <li><strong>Biblioteca de 10.000 exemplars: 147.000 EUR</strong> — Preu mitjà del llibre 2024: 14,69 EUR (FGEE) × 10.000.</li>
              </ul>

              <h3 className="font-heading text-base font-bold text-foreground">
                Formació i recerca
              </h3>
              <ul className="text-foreground-muted text-sm leading-relaxed list-disc list-inside space-y-2">
                <li>
                  <strong>Curs universitari per a adults: 1.000 EUR</strong> — UOC, preus públics regulats 2024-2025.{" "}
                  <a href="https://www.uoc.edu/ca/estudis/formacio-continua" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline">Font</a>
                </li>
                <li>
                  <strong>Matrícula universitària anual: 1.200 EUR</strong> — Decret 113/2024 (DOGC), 60 crèdits × 17,69 EUR + taxes.{" "}
                  <a href="https://universitats.gencat.cat/ca/acces-universitat/sobre-preus-beques/preus-estudis-universitaris/" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline">Font</a>
                </li>
                <li>
                  <strong>Beca Erasmus (9 mesos): 3.500 EUR</strong> — SEPIE 2024, 350 EUR/mes (Grup 1) + ajut viatge.{" "}
                  <a href="https://sepie.es/convocatoria/en-convocatoria.html" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline">Font</a>
                </li>
                <li>
                  <strong>Beca per a màster públic: 4.000 EUR</strong> — MEC 2024-2025, matrícula + complement renda.{" "}
                  <a href="https://www.becaseducacion.gob.es/becas-y-ayudas/universidad-grado-master/tipos-de-becas.html" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline">Font</a>
                </li>
                <li>
                  <strong>Investigador/a científic/any: 55.000 EUR</strong> — Contract postdoctoral Juan de la Cierva
                  (AEI): salari + SS patronal + overhead institucional 21%.{" "}
                  <a href="https://www.aei.gob.es/convocatorias/buscador-convocatorias/ayudas-contratos-juan-cierva-formacion-2024" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline">Font</a>
                </li>
              </ul>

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
              Es mostren 3 equivalències seleccionades <strong>aleatòriament</strong> entre les
              adequades per l&apos;escala de l&apos;import, garantint diversitat
              de categories (personal, professional, infraestructura). La
              comparativa de la targeta compartible és sempre determinista.
            </p>
          </section>

          {/* Pressupostos i eficiència */}
          <section id="pressupostos">
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Pressupostos i efici&egrave;ncia: &laquo;Qu&egrave; compra cada euro?&raquo;
            </h2>

            <section className="glass-subtle border-l-4 border-primary/40 p-4 sm:p-6 rounded-r-xl mb-6">
              <p className="text-foreground leading-relaxed">
                Tota persona hauria de poder saber com es gasten els seus impostos i si el servei
                que rep millora amb el temps. La secci&oacute; <strong>&laquo;Qu&egrave; compra cada
                euro?&raquo;</strong> de la p&agrave;gina de pressupostos compara l&apos;evoluci&oacute;
                del cost real de cada departament amb els indicadors de servei que la pr&ograve;pia
                Generalitat publica.
              </p>
            </section>

            <h3 className="font-heading text-base font-bold text-foreground mb-1 mt-6">
              Qu&egrave; mesurem
            </h3>
            <div className="space-y-3 text-foreground-muted leading-relaxed">
              <p>
                Comparem l&apos;evoluci&oacute; del cost real de cada departament de la Generalitat
                &mdash; descomptant la inflaci&oacute; &mdash; amb indicadors de qualitat del servei
                que la pr&ograve;pia Generalitat publica al{" "}
                <a href="https://analisi.transparenciacatalunya.cat" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline underline-offset-2">Portal de dades obertes de Catalunya</a>.
                L&apos;objectiu &eacute;s respondre una pregunta senzilla: cada euro p&uacute;blic
                compra m&eacute;s servei o menys servei que fa uns anys?
              </p>
              <p>
                Per exemple, si el pressupost de Salut ha crescut un 24% en termes reals per&ograve;
                la llista d&apos;espera quir&uacute;rgica no ha millorat proporcionalment,
                l&apos;an&agrave;lisi reflectir&agrave; que cada euro &laquo;compra&raquo; menys
                servei sanitari que abans.
              </p>
              <p>
                Aquesta an&agrave;lisi <strong>no determina la causa</strong> de les difer&egrave;ncies.
                Les causes poden incloure canvis en el model de gesti&oacute;, inflaci&oacute; sectorial,
                variacions demogr&agrave;fiques, externalitzaci&oacute; de serveis, o inefici&egrave;ncies.
                L&apos;an&agrave;lisi exposa la dada, no la interpretaci&oacute;.
              </p>
            </div>

            <h3 className="font-heading text-base font-bold text-foreground mb-1 mt-6">
              Com ho calculem
            </h3>
            <div className="space-y-3 text-foreground-muted leading-relaxed">
              <p>
                Per a cada departament, prenem un o dos indicadors de servei i comparem el valor
                de l&apos;any base amb el de l&apos;&uacute;ltim any disponible. Quan l&apos;indicador
                &eacute;s de tipus &laquo;com m&eacute;s, millor&raquo; (per exemple, persones
                assegurades a CatSalut), la comparaci&oacute; &eacute;s directa. Quan &eacute;s
                de tipus &laquo;com menys, millor&raquo; (per exemple, dies d&apos;espera per a
                cirurgia), s&apos;inverteix.
              </p>
              <p>
                Quan un departament t&eacute; m&eacute;s d&apos;un indicador, els combinem
                amb una <strong>mitjana geom&egrave;trica</strong> &mdash; el mateix m&egrave;tode
                que les Nacions Unides utilitzen per calcular l&apos;&Iacute;ndex de Desenvolupament
                Hum&agrave; (IDH) i que l&apos;OCDE recomana al seu{" "}
                <em>Handbook on Constructing Composite Indicators</em> (2008). La mitjana
                geom&egrave;trica evita que un indicador molt bo amagui un altre que va malament:
                per obtenir un bon resultat, tots els indicadors han de millorar.
              </p>
              <p>
                Per comparar despesa entre anys diferents sense que la inflaci&oacute; distorsioni
                els resultats, deflactem els pressupostos amb l&apos;IPC de Catalunya publicat per
                l&apos;<a href="https://www.ine.es/jaxiT3/Tabla.htm?t=50913" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline underline-offset-2">INE</a>.
                Aix&ograve; converteix els euros de cada any en &laquo;euros constants&raquo;
                &mdash; el poder adquisitiu real descomptant l&apos;encariment general de preus.
              </p>
            </div>

            <h3 className="font-heading text-base font-bold text-foreground mb-1 mt-6">
              Fonts de dades
            </h3>
            <div className="glass-subtle p-4 rounded-xl mt-2 space-y-2">
              <div className="space-y-3 text-foreground-muted text-sm leading-relaxed">
                <div>
                  <strong className="text-foreground">Salut:</strong>{" "}
                  Poblaci&oacute; assegurada CatSalut (dataset{" "}
                  <code className="text-xs bg-white/5 px-1 rounded">ftq4-h9vk</code>)
                  + Dies mitjans d&apos;espera per a cirurgia electiva (CatSalut, XML mensual).
                </div>
                <div>
                  <strong className="text-foreground">Interior:</strong>{" "}
                  Fets penals resolts i taxa de resoluci&oacute; (dataset{" "}
                  <code className="text-xs bg-white/5 px-1 rounded">qnyt-emjc</code>).
                </div>
                <div>
                  <strong className="text-foreground">CCMA (TV3):</strong>{" "}
                  Quota de pantalla d&apos;audi&egrave;ncia (Idescat / Kantar Media).
                </div>
                <div>
                  <strong className="text-foreground">Drets Socials:</strong>{" "}
                  Persones ateses als Serveis Socials B&agrave;sics (dataset{" "}
                  <code className="text-xs bg-white/5 px-1 rounded">fvnd-jbxf</code>)
                  + Beneficiaris de prestacions de depend&egrave;ncia (dataset{" "}
                  <code className="text-xs bg-white/5 px-1 rounded">fp8n-2tg5</code>).
                </div>
                <div>
                  <strong className="text-foreground">Cost per departament:</strong>{" "}
                  Execuci&oacute; pressupost&agrave;ria de la Generalitat (dataset{" "}
                  <code className="text-xs bg-white/5 px-1 rounded">ajns-4mi7</code>).
                </div>
                <div>
                  <strong className="text-foreground">Deflactor:</strong>{" "}
                  IPC Catalunya (INE, s&egrave;rie{" "}
                  <code className="text-xs bg-white/5 px-1 rounded">IPC251852</code>).
                </div>
              </div>
            </div>

            <h3 className="font-heading text-base font-bold text-foreground mb-1 mt-6">
              Limitacions
            </h3>
            <ol className="list-decimal list-inside space-y-2 text-foreground-muted leading-relaxed mt-2">
              <li>
                <strong className="text-foreground">Indicadors parcials:</strong>{" "}
                Utilitzem nom&eacute;s un o dos indicadors per departament. No pretenen ser una
                avaluaci&oacute; completa de tota l&apos;activitat del departament, sin&oacute;
                una mostra representativa del servei m&eacute;s visible.
              </li>
              <li>
                <strong className="text-foreground">Anys base diferents:</strong>{" "}
                Cada departament t&eacute; el seu propi any base segons la disponibilitat de dades.
                Aix&ograve; vol dir que els resultats de departaments diferents no s&oacute;n
                directament comparables entre si.
              </li>
              <li>
                <strong className="text-foreground">IPC general vs. sectorial:</strong>{" "}
                Utilitzem l&apos;IPC general de Catalunya com a deflactor. Hem verificat que la
                difer&egrave;ncia amb l&apos;IPC sectorial sanitari no &eacute;s significativa
                en el per&iacute;ode analitzat (font: INE, s&egrave;ries IPC per grups ECOICOP),
                per&ograve; &eacute;s una aproximaci&oacute;.
              </li>
              <li>
                <strong className="text-foreground">Causes m&uacute;ltiples:</strong>{" "}
                L&apos;an&agrave;lisi no determina per qu&egrave; un departament &laquo;compra&raquo;
                m&eacute;s o menys servei. Les causes poden incloure canvis en el model de
                gesti&oacute;, inflaci&oacute; sectorial, variacions demogr&agrave;fiques,
                externalitzaci&oacute; de serveis, o inefici&egrave;ncies reals.
              </li>
            </ol>

            <h3 className="font-heading text-base font-bold text-foreground mb-1 mt-6">
              Refer&egrave;ncies
            </h3>
            <ul className="list-disc list-inside space-y-2 text-foreground-muted text-sm leading-relaxed mt-2">
              <li>
                OECD/JRC (2008).{" "}
                <em>Handbook on Constructing Composite Indicators: Methodology and User Guide.</em>{" "}
                ISBN 978-92-64-04345-9.
              </li>
              <li>
                UNDP.{" "}
                <em>Human Development Report &mdash; Technical Notes</em>{" "}
                (metodologia de l&apos;&Iacute;ndex de Desenvolupament Hum&agrave;).
              </li>
              <li>
                INE &mdash; IPC Catalunya:{" "}
                <a href="https://www.ine.es/jaxiT3/Tabla.htm?t=50913" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline underline-offset-2">
                  ine.es/jaxiT3/Tabla.htm?t=50913
                </a>
              </li>
              <li>
                Portal de Dades Obertes de Catalunya:{" "}
                <a href="https://analisi.transparenciacatalunya.cat" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline underline-offset-2">
                  analisi.transparenciacatalunya.cat
                </a>
              </li>
            </ul>
          </section>

          {/* Disclaimers */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              Disclaimers
            </h2>
            <p className="text-foreground-muted leading-relaxed">
              L&apos;objectiu del Menjometre Score és ajudar ciutadans i periodistes a identificar
              patrons estadístics que mereixen atenció pública. La majoria de subvencions són
              legítimes i necessàries. Un <em>score</em> alt identifica patrons estadístics
              de volum, freqüència o dominància — no irregularitat.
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
              <a href="https://x.com/gmnzgerard" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline underline-offset-2">Gerard Giménez Adsuar</a>.
              Si ets desenvolupador/a i vols contribuir — corregir dades, millorar
              l&apos;algorisme, afegir noves fonts o optimitzar el rendiment — el
              repositori és obert a contribucions.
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
              un error a les dades, o vols proposar una millora:
            </p>
            <div className="flex flex-col sm:flex-row gap-3 mt-3">
              <a
                href="/suggeriments"
                className="inline-flex items-center gap-2 px-4 py-2 glass-subtle text-primary hover:text-primary-light font-medium rounded-xl transition-colors"
              >
                Envia un suggeriment →
              </a>
              <a
                href="https://gitlab.com/menjometre/menjometre/-/issues/new"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 glass-subtle text-primary hover:text-primary-light font-medium rounded-xl transition-colors"
              >
                Obre un issue a GitLab →
              </a>
            </div>
          </section>

        </div>
      </main>

      <Footer />
    </div>
  );
}
