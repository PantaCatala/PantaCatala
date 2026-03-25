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
        <h1 className="font-heading text-3xl font-bold mb-4">
          Avís <em className="italic">legal</em>
        </h1>
        <p className="text-foreground-muted text-xs mb-8">
          Darrera actualització: 25 de març de 2026
        </p>

        <div className="glass p-8 space-y-8 text-foreground-muted text-sm leading-relaxed">
          {/* 1. Naturalesa del projecte */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              1. Naturalesa del projecte
            </h2>
            <p>
              Menjòmetre és un observatori independent i no institucional que analitza
              dades públiques de concessions de subvencions i contractació pública a
              Catalunya. No està vinculat a cap administració pública, partit polític,
              entitat privada ni organització de cap tipus.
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
            <p className="mt-2">
              Aquest portal <strong>no constitueix una prestació de serveis de la
              societat de la informació</strong> amb ànim de lucre en el sentit de
              la LSSI-CE (Llei 34/2002, Art. 10). És un projecte personal sense
              activitat econòmica.
            </p>
            <p className="mt-3">
              <strong>Responsable:</strong> Segell Fosc
              <br />
              <strong>Contacte:</strong>{" "}
              <a
                href="mailto:segellfosc_dev@proton.me"
                className="text-primary hover:text-primary-light"
              >
                segellfosc_dev@proton.me
              </a>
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

          {/* 3. Processament, algorisme i intel·ligència artificial */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              3. Processament automatitzat i intel·ligència artificial
            </h2>
            <p>
              Les dades de les fonts oficials es processen automàticament mitjançant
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
                i classificació amb intel·ligència artificial
              </li>
            </ul>
            <p className="mt-3">
              <strong>Qualsevol d&apos;aquests processos pot contenir errors de
              programari (bugs)</strong> que provoquin dades incorrectes, imports
              erronis, entitats mal identificades, duplicats no detectats, o
              qualsevol altra inexactitud. L&apos;autor no garanteix el correcte
              funcionament del programari en cap moment.
            </p>

            <h3 className="font-heading text-lg font-semibold text-foreground mt-5 mb-2">
              Ús d&apos;intel·ligència artificial
            </h3>
            <p>
              Menjòmetre utilitza models d&apos;intel·ligència artificial (IA){" "}
              <strong>exclusivament per a processar dades de domini públic</strong>{" "}
              ja publicades en registres oficials. No s&apos;utilitza IA per a
              processar informació privada ni dades personals. Aquests models{" "}
              <strong>poden generar resultats incorrectes, classificacions
              errònies, o atribucions equivocades</strong> (fenomen conegut com
              a &ldquo;al·lucinació&rdquo;).
            </p>
            <p className="mt-2">
              D&apos;acord amb el Reglament europeu d&apos;Intel·ligència
              Artificial (UE 2024/1689, Art. 14), informem que el sistema d&apos;IA
              s&apos;utilitza exclusivament per a classificació descriptiva de
              dades públiques ja disponibles, sense presa de decisions automatitzades
              que afectin drets o interessos legals de cap persona o entitat.
            </p>
            <p className="mt-2">
              Tot el codi font és obert i auditable a{" "}
              <a
                href="https://gitlab.com/menjometre/menjometre"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:text-primary-light"
              >
                gitlab.com/menjometre/menjometre
              </a>
              .
            </p>
          </section>

          {/* 4. Score i restriccions d'ús */}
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
              Un score alt NO implica irregularitat, frau, malversació, corrupció
              ni cap activitat il·lícita de cap tipus.
            </p>
            <p className="mt-2">
              La inclusió d&apos;una entitat al portal o al ranking no constitueix cap acusació
              ni implica cap irregularitat. L&apos;score no constitueix cap acusació, imputació
              ni valoració moral sobre cap entitat ni persona. És una mètrica estadística
              descriptiva basada exclusivament en dades públiques agregades. Moltes entitats
              amb scores alts operen de forma totalment legítima i eficient. Els contribuents,
              com a stakeholders últims dels diners públics, tenen dret a accedir a aquesta informació.
            </p>
            <p className="mt-2">
              Les equivalències orientatives (salaris, serveis, equipament) són
              aproximacions d&apos;ordre de magnitud per facilitar la comprensió dels
              imports. <strong>Poden contenir errors significatius</strong> i no
              representen costos exactes, usos reals dels fons, ni cap estimació
              financera fiable. No s&apos;han d&apos;utilitzar per a la presa de decisions.
            </p>

            <h3 className="font-heading text-lg font-semibold text-foreground mt-5 mb-2">
              Restriccions d&apos;ús de l&apos;score
            </h3>
            <p>
              El Menjòmetre Score <strong>no pot ser utilitzat</strong> per a:
            </p>
            <ul className="list-disc list-inside space-y-1 mt-2 ml-2">
              <li>Decisions de crèdit, finançament o solvència</li>
              <li>Avaluació de candidats en processos de contractació pública o privada</li>
              <li>Decisions administratives o legals vinculants de cap tipus</li>
              <li>Elaboració de perfils de risc creditici o financer</li>
            </ul>
            <p className="mt-2">
              L&apos;score està dissenyat exclusivament per a fins de transparència
              pública, investigació periodística i anàlisi exploratòria.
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
              de cap tipus, incloent però no limitant-se a:
            </p>
            <ul className="list-disc list-inside space-y-1 mt-2 ml-2">
              <li>Exactitud, completesa o actualitat de les dades</li>
              <li>Correcte funcionament del programari, els algorismes o els models d&apos;IA</li>
              <li>Absència d&apos;errors, duplicats o omissions</li>
              <li>Correcta identificació o classificació d&apos;entitats</li>
              <li>Adequació per a qualsevol finalitat concreta</li>
              <li>Disponibilitat continuada o ininterrompuda del servei</li>
            </ul>
            <p className="mt-3">
              L&apos;autor <strong>no es fa responsable</strong> de cap dany directe,
              indirecte, incidental, conseqüencial o de qualsevol altra naturalesa
              derivat de l&apos;ús o la impossibilitat d&apos;ús d&apos;aquesta web,
              incloent però no limitant-se a:
            </p>
            <ul className="list-disc list-inside space-y-1 mt-2 ml-2">
              <li>Decisions preses en base a la informació publicada</li>
              <li>Perjudicis reputacionals derivats de dades incorrectes o desactualitzades</li>
              <li>Pèrdues econòmiques de qualsevol tipus</li>
              <li>Interrupcions del servei, errors tècnics o indisponibilitat de la web</li>
            </ul>
            <p className="mt-3">
              L&apos;usuari utilitza aquesta web sota la seva pròpia responsabilitat
              i reconeix que les dades poden ser inexactes o estar desactualitzades.
              Es recomana <strong>verificar sempre la informació a les fonts originals</strong>{" "}
              (RAISC, BDNS, BORME) abans de prendre qualsevol decisió basada en les
              dades publicades.
            </p>
          </section>

          {/* 6. Desvinculació de l'ús per tercers */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              6. Desvinculació de l&apos;ús per tercers
            </h2>
            <p>
              Menjòmetre <strong>no es fa responsable de l&apos;ús, reproducció,
              distribució, interpretació o recontextualització</strong> que terceres
              persones o entitats facin de les dades publicades en aquest portal,
              ja sigui de forma total o parcial, incloses però no limitades a:
            </p>
            <ul className="list-disc list-inside space-y-1 mt-2 ml-2">
              <li>
                Publicacions a xarxes socials, blogs, mitjans de comunicació o
                qualsevol altra plataforma que reprodueixin, citin o facin referència
                a dades de Menjòmetre
              </li>
              <li>
                Captures de pantalla, gràfics, taules o qualsevol representació
                visual extreta del portal
              </li>
              <li>
                Conclusions, interpretacions o afirmacions derivades de les dades
                que no hagin estat publicades per Menjòmetre
              </li>
              <li>
                Usos de les dades amb finalitats difamatòries, comercials,
                polítiques o de qualsevol altra naturalesa
              </li>
            </ul>
            <p className="mt-3">
              Qualsevol persona que redistribueixi dades de Menjòmetre ho fa{" "}
              <strong>sota la seva exclusiva responsabilitat</strong>. L&apos;autor
              no avala, verifica ni controla l&apos;ús que tercers puguin fer de
              la informació, i declina tota responsabilitat per danys directes o
              indirectes que se&apos;n puguin derivar.
            </p>
            <p className="mt-2">
              Si detecteu un ús incorrecte o distorsionat de les dades de Menjòmetre
              per part de tercers, podeu informar-nos a{" "}
              <a
                href="mailto:segellfosc_dev@proton.me"
                className="text-primary hover:text-primary-light"
              >
                segellfosc_dev@proton.me
              </a>
              , però <strong>Menjòmetre no té obligació ni capacitat de controlar
              l&apos;ús que tercers facin de dades públiques</strong>.
            </p>
          </section>

          {/* 7. Privacitat i dades publicades */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              7. Privacitat i dades publicades
            </h2>

            {/* 7a. Visitants */}
            <h3 className="font-heading text-lg font-semibold text-foreground mt-4 mb-2">
              7a. Visitants
            </h3>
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

            {/* 7b. Dades publicades — Base legal */}
            <h3 className="font-heading text-lg font-semibold text-foreground mt-6 mb-2">
              7b. Dades publicades — Base legal
            </h3>
            <p>
              Les dades publicades a Menjòmetre provenen exclusivament de registres
              oficials la publicació dels quals és obligatòria per llei:
            </p>
            <ul className="list-disc list-inside space-y-1 mt-2 ml-2">
              <li>
                <strong>Ley 38/2003</strong>, General de Subvenciones, Art. 20 (BDNS)
              </li>
              <li>
                <strong>Ley 19/2013</strong>, de Transparencia, Art. 8
                (contractes i subvencions)
              </li>
              <li>
                <strong>Codi de Comerç</strong>, Art. 16-24, i{" "}
                <strong>RD 1784/1996</strong> (BORME)
              </li>
              <li>
                <strong>Llei 19/2014</strong>, de Transparència de Catalunya
                (RAISC / Dades Obertes)
              </li>
            </ul>
            <p className="mt-3">
              La immensa majoria d&apos;entitats publicades són{" "}
              <strong>persones jurídiques</strong> (empreses, fundacions,
              associacions), les quals no estan cobertes pel RGPD
              (Reglament UE 2016/679).
            </p>
            <p className="mt-2">
              Per a les dades de persones físiques (càrrecs directius del BORME,
              càrrecs públics), el tractament es realitza a l&apos;empara de:
            </p>
            <ul className="list-disc list-inside space-y-1 mt-2 ml-2">
              <li>
                <strong>Art. 6(1)(f) RGPD</strong> — interès legítim en la
                transparència i fiscalització de la despesa pública
              </li>
              <li>
                <strong>Art. 17(3)(b) RGPD</strong> — les dades existeixen per
                obligació legal
              </li>
              <li>
                <strong>Art. 85 RGPD</strong> — tractament amb fins periodístics
                i d&apos;informació pública
              </li>
            </ul>
            <p className="mt-3">
              Menjòmetre <strong>no emmagatzema NIF, DNI ni cap identificador
              fiscal de persones físiques</strong>.
            </p>

            {/* 7c. Termini de conservació */}
            <h3 className="font-heading text-lg font-semibold text-foreground mt-6 mb-2">
              7c. Termini de conservació
            </h3>
            <p>
              Les dades es conserven amb finalitats d&apos;arxiu d&apos;interès
              públic i per garantir la traçabilitat històrica de la despesa
              pública (Art. 17(3)(d) RGPD).
            </p>
          </section>

          {/* 8. Drets dels interessats */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              8. Drets dels interessats i sol·licituds
            </h2>
            <p>
              Si detecteu errors en les dades o voleu exercir els vostres drets, podeu
              contactar-nos a través de:
            </p>
            <ul className="list-disc list-inside space-y-1 mt-2 ml-2">
              <li>
                Obrir una incidència a{" "}
                <a
                  href="https://gitlab.com/menjometre/menjometre/-/issues"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:text-primary-light"
                >
                  GitLab Issues
                </a>
              </li>
              <li>
                Utilitzar el{" "}
                <a href="/suggeriments" className="text-primary hover:text-primary-light">
                  formulari de feedback
                </a>
              </li>
              <li>
                Correu electrònic:{" "}
                <a
                  href="mailto:segellfosc_dev@proton.me"
                  className="text-primary hover:text-primary-light"
                >
                  segellfosc_dev@proton.me
                </a>
              </li>
            </ul>
            <p className="mt-3">
              D&apos;acord amb el RGPD, els interessats tenen dret a:
            </p>
            <ul className="list-disc list-inside space-y-1 mt-2 ml-2">
              <li><strong>Accés</strong> — sol·licitar confirmació de si es tracten dades personals i obtenir-ne còpia</li>
              <li><strong>Rectificació</strong> — sol·licitar la correcció de dades inexactes</li>
              <li><strong>Supressió</strong> — sol·licitar l&apos;eliminació de dades personals</li>
              <li><strong>Oposició</strong> — oposar-se al tractament per motius relacionats amb la seva situació particular</li>
            </ul>
            <p className="mt-3">
              Les sol·licituds s&apos;avaluaran individualment. Es podrà
              denegar la supressió quan les dades provinguin de registres oficials
              obligatoris (Art. 17(3)(b) RGPD) o quan prevalgui l&apos;interès públic
              en la transparència de la despesa pública.
            </p>
            <p className="mt-2">
              Si una entitat considera que les dades publicades són incorrectes,
              hauria de verificar primer la informació a les fonts originals (RAISC
              i BDNS), ja que Menjòmetre només reprodueix dades ja publicades per
              les administracions.
            </p>
            <p className="mt-2">
              El termini de resposta a qualsevol sol·licitud és de <strong>30 dies</strong> des
              de la recepció. Les correccions de dades verificablement errònies
              es tramitaran amb la màxima celeritat possible.
            </p>
            <p className="mt-3">
              Si considereu que el tractament de les vostres dades no és correcte,
              podeu presentar una reclamació davant:
            </p>
            <ul className="list-disc list-inside space-y-1 mt-2 ml-2">
              <li>
                <strong>APDCat</strong> — Autoritat Catalana de Protecció de Dades:{" "}
                <a
                  href="https://apdcat.gencat.cat"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:text-primary-light"
                >
                  apdcat.gencat.cat
                </a>
              </li>
              <li>
                <strong>AEPD</strong> — Agencia Española de Protección de Datos:{" "}
                <a
                  href="https://www.aepd.es"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:text-primary-light"
                >
                  aepd.es
                </a>
              </li>
            </ul>
          </section>

          {/* 9. Propietat intel·lectual */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              9. Propietat intel·lectual
            </h2>
            <p>
              El codi font de Menjòmetre és programari de codi obert. Les dades
              publicades provenen de fonts oficials públiques i es reprodueixen
              d&apos;acord amb les llicències de dades obertes de les administracions
              emissores.
            </p>
          </section>

          {/* 10. Disponibilitat del servei */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              10. Disponibilitat del servei
            </h2>
            <p>
              Menjòmetre no garanteix la disponibilitat continuada, ininterrompuda
              ni lliure d&apos;errors del portal. El servei pot ser suspès,
              modificat o interromput en qualsevol moment sense previ avís per
              raons tècniques, de manteniment o de qualsevol altra naturalesa.
            </p>
          </section>

          {/* 11. Legislació */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              11. Legislació aplicable
            </h2>
            <p>
              Aquest avís legal es regeix per la legislació espanyola i europea
              aplicable, incloent el RGPD (UE 2016/679), el Reglament
              d&apos;Intel·ligència Artificial (UE 2024/1689) i la normativa
              catalana de protecció de dades i transparència. Per a qualsevol
              controvèrsia derivada de l&apos;ús d&apos;aquesta web, seran competents
              els jutjats i tribunals de Barcelona.
            </p>
          </section>

          {/* 12. Modificacions */}
          <section>
            <h2 className="font-heading text-xl font-bold text-foreground mb-3">
              12. Modificacions
            </h2>
            <p>
              L&apos;autor es reserva el dret de modificar aquest avís legal en
              qualsevol moment. L&apos;ús continuat de la web
              implica l&apos;acceptació de les condicions vigents en cada moment.
              Es recomana revisar periòdicament aquesta pàgina.
            </p>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
