import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Avís legal",
  description:
    "Avís legal, limitació de responsabilitat i política de privacitat de Menjòmetre.",
};

export default function AvisLegalPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="flex-1 max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="font-heading text-3xl font-bold mb-8">
          Avís <em className="italic">legal</em>
        </h1>

        <div className="glass p-8 space-y-8 text-foreground-muted text-sm leading-relaxed">
          {/* 1. Naturalesa del projecte */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              1. Naturalesa del projecte
            </h2>
            <p>
              Menjòmetre es un observatori independent i no institucional que analitza
              dades publiques de concessions de subvencions a Catalunya. No esta vinculat
              a cap administració pública, partit polític, entitat privada ni organització
              de cap tipus.
            </p>
            <p className="mt-2">
              Aquesta web ha estat creada al 100% amb IA a instrucció de{" "}
              <a
                href="https://segellfosc.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:text-primary-light"
              >
                Segell Fosc
              </a>
              {" "}&mdash; &ldquo;Vanitas delenda est&rdquo;.
              Sense ànim de lucre, amb l&apos;objectiu de facilitar l&apos;accés ciutadà
              a informació pública ja disponible en registres oficials.
            </p>
            <p className="mt-2">
              L&apos;objectiu del portal és facilitar la fiscalització de la despesa pública,
              ajudant ciutadans i periodistes a detectar patrons de concentració. La majoria
              de subvencions són legítimes i necessàries.
            </p>
          </section>

          {/* 2. Fonts de dades */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              2. Fonts de dades i limitacions
            </h2>
            <p>
              Tota la informació publicada a Menjòmetre prové exclusivament de fonts
              oficials públiques:
            </p>
            <ul className="list-disc list-inside space-y-1 mt-2 ml-2">
              <li>
                <strong>RAISC</strong> — Registre d&apos;Ajuts i Subvencions de Catalunya
                (Generalitat de Catalunya)
              </li>
              <li>
                <strong>BDNS</strong> — Base de Datos Nacional de Subvenciones
                (Gobierno de España)
              </li>
              <li>
                <strong>Dades Obertes de Catalunya</strong> — Contractació pública de Catalunya
                (Generalitat de Catalunya, dataset <code className="text-xs">ybgg-dgi6</code>)
              </li>
              <li>
                <strong>BORME</strong> — Boletín Oficial del Registro Mercantil
                (BOE / Ministerio de Justicia). Dades de govern corporatiu
                (nomenaments, cessaments, càrrecs) publicades al registre mercantil
                d&apos;acord amb el Codi de Comerç (Art. 16-24) i el RD 1784/1996 (Art. 12).
              </li>
            </ul>
            <p className="mt-3">
              Aquestes fonts oficials <strong>poden contenir errors, omissions,
              duplicats, dades incompletes o desactualitzades</strong>. Menjòmetre
              reprodueix aquestes dades tal com es publiquen, sense cap garantia
              d&apos;exactitud ni completesa. L&apos;autor no es responsable dels
              errors presents a les fonts originals.
            </p>
          </section>

          {/* 3. Processament i algorisme */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              3. Processament automatitzat i algorítme
            </h2>
            <p>
              Les dades de les fonts oficials es processen automaticament mitjançant
              programari de codi obert. Aquest processament inclou:
            </p>
            <ul className="list-disc list-inside space-y-1 mt-2 ml-2">
              <li>Importació i normalització de registres</li>
              <li>Deduplicació d&apos;entitats per nom normalitzat (slug)</li>
              <li>Reconciliació entre fonts per evitar doble comptatge</li>
              <li>Agregació d&apos;imports i càlcul d&apos;estadístiques</li>
              <li>Càlcul d&apos;un score algorítmic (Menjòmetre Score)</li>
              <li>
                Enriquiment amb fonts públiques mitjançant cerca web automatitzada
                (SerperAPI) i classificació amb intel·ligència artificial (GPT-4o)
              </li>
            </ul>
            <p className="mt-3">
              <strong>Qualsevol d&apos;aquests processos pot contenir errors de
              programari (bugs)</strong> que provoquin dades incorrectes, imports
              erronis, entitats mal identificades, duplicats no detectats, o
              qualsevol altra inexactitud. L&apos;autor no garanteix el correcte
              funcionament del programari en cap moment.
            </p>
            <p className="mt-2">
              Tot el codi font es obert i auditable a{" "}
              <a
                href="https://github.com/segellfoscIA/menjometre"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:text-primary-light"
              >
                github.com/segellfoscIA/menjometre
              </a>
              .
            </p>
          </section>

          {/* 4. Score */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              4. Interpretació del Menjòmetre Score
            </h2>
            <p>
              El Menjòmetre Score és un indicador estadístic que mesura patrons de
              concentració, recurrència i dominància en la recepció de subvencions
              públiques.
            </p>
            <p className="mt-2 font-semibold text-foreground">
              Un score alt NO implica irregularitat, frau, malversacio, corrupció
              ni cap activitat il·licita de cap tipus.
            </p>
            <p className="mt-2">
              La inclusió d&apos;una entitat al portal o al ranking no constitueix cap acusació
              ni implica cap irregularitat. L&apos;score no constitueix cap acusació, imputació
              ni valoració moral sobre cap entitat ni persona. És una mètrica estadística
              descriptiva basada exclusivament en dades publiques agregades. Moltes entitats
              amb scores alts operen de forma totalment legítima i eficient. Els contribuents,
              com a stakeholders últims dels diners públics, tenen dret a accedir a aquesta informació.
            </p>
            <p className="mt-2">
              Les equivalències orientatives (salaris, serveis, equipament) són
              aproximacions d&apos;ordre de magnitud per facilitar la comprensió dels
              imports i no representen costos exactes ni usos reals dels fons.
            </p>
          </section>

          {/* 5. Limitació de responsabilitat */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              5. Limitació de responsabilitat
            </h2>
            <p>
              La informació publicada a Menjòmetre es proporciona <strong>&quot;tal
              qual&quot; (as is)</strong>, sense cap garantia expressa ni implícita
              de cap tipus, incloent pero no limitant-se a:
            </p>
            <ul className="list-disc list-inside space-y-1 mt-2 ml-2">
              <li>Exactitud, completesa o actualitat de les dades</li>
              <li>Correcte funcionament del programari i els algorismes</li>
              <li>Absencia d&apos;errors, duplicats o omissions</li>
              <li>Correcta identificació o classificació d&apos;entitats</li>
              <li>Adequacio per a qualsevol finalitat concreta</li>
            </ul>
            <p className="mt-3">
              L&apos;autor <strong>no es fa responsable</strong> de cap dany directe,
              indirecte, incidental, conseqüencial o de qualsevol altra naturalesa
              derivat de l&apos;us o la impossibilitat d&apos;us d&apos;aquesta web,
              incloent pero no limitant-se a:
            </p>
            <ul className="list-disc list-inside space-y-1 mt-2 ml-2">
              <li>Decisions preses en base a la informació publicada</li>
              <li>Perjudicis reputacionals derivats de dades incorrectes</li>
              <li>Perdues economiques de qualsevol tipus</li>
              <li>Us de la informacio per part de tercers</li>
            </ul>
            <p className="mt-3">
              L&apos;usuari utilitza aquesta web sota la seva propia responsabilitat
              i reconeix que les dades poden ser inexactes o estar desactualitzades.
            </p>
          </section>

          {/* 6. Privacitat */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              6. Privacitat i dades personals
            </h2>
            <p>
              Menjòmetre <strong>no recull, emmagatzema ni processa cap dada personal
              identificativa dels seus visitants</strong>. Concretament:
            </p>
            <ul className="list-disc list-inside space-y-1 mt-2 ml-2">
              <li>No utilitza cookies de cap tipus</li>
              <li>No recull adreces IP, correus electrònics ni cap altra dada identificativa</li>
              <li>El formulari de feedback no recull ni emmagatzema cap dada personal</li>
            </ul>
            <p className="mt-3">
              <strong>Analítica anònima:</strong> Menjòmetre utilitza{" "}
              <a
                href="https://vercel.com/docs/analytics"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:text-primary-light"
              >
                Vercel Analytics
              </a>
              {" "}per mesurar el nombre de visites de forma agregada. Aquest servei{" "}
              <strong>no utilitza cookies, no recull dades personals identificatives
              i no fa seguiment individual dels visitants</strong>. Les mètriques
              recollides (pàgines vistes, país d&apos;origen aproximat) són anònimes
              i agregades. Podeu consultar la{" "}
              <a
                href="https://vercel.com/docs/analytics/privacy-policy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:text-primary-light"
              >
                política de privacitat de Vercel Analytics
              </a>
              {" "}per a més detalls.
            </p>
            <p className="mt-3">
              Les dades d&apos;entitats i persones físiques publicades a la web
              provenen exclusivament de registres oficials públics i són reproduïdes
              tal com es publiquen per les administracions corresponents.
            </p>
          </section>

          {/* 7. Correccions */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              7. Sol·licituds de correcció
            </h2>
            <p>
              Si detecteu errors en les dades o voleu sol·licitar una correcció, podeu:
            </p>
            <ul className="list-disc list-inside space-y-1 mt-2 ml-2">
              <li>
                Obrir una incidencia a{" "}
                <a
                  href="https://github.com/segellfoscIA/menjometre/issues"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:text-primary-light"
                >
                  GitHub Issues
                </a>
              </li>
              <li>
                Utilitzar el{" "}
                <a href="/suggeriments" className="text-primary hover:text-primary-light">
                  formulari de feedback
                </a>
              </li>
            </ul>
            <p className="mt-2">
              L&apos;autor fara els esforços raonables per corregir errors verificables,
              pero no garanteix terminis de resposta ni resolucio.
            </p>
            <p className="mt-2">
              Si una entitat considera que les dades publicades son incorrectes,
              hauria de verificar primer la informació a les fonts originals (RAISC
              i BDNS), ja que Menjòmetre només reprodueix dades ja publicades per
              les administracions.
            </p>
          </section>

          {/* 8. Propietat intel·lectual */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              8. Propietat intel·lectual
            </h2>
            <p>
              El codi font de Menjòmetre es programari de codi obert. Les dades
              publicades provenen de fonts oficials publiques i es reprodueixen
              d&apos;acord amb les llicencies de dades obertes de les administracions
              emissores.
            </p>
          </section>

          {/* 9. Legislació */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              9. Legislació aplicable
            </h2>
            <p>
              Aquest avís legal es regeix per la legislació espanyola. Per a qualsevol
              controversia derivada de l&apos;us d&apos;aquesta web, seran competents
              els jutjats i tribunals de Barcelona.
            </p>
          </section>

          {/* 10. Modificacions */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              10. Modificacions
            </h2>
            <p>
              L&apos;autor es reserva el dret de modificar aquest avís legal en
              qualsevol moment sense previ avís. L&apos;us continuat de la web
              implica l&apos;acceptacio de les condicions vigents en cada moment.
            </p>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
