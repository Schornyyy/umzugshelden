import React from "react";
import ContactForm from "@/components/ContactForm";
import JsonLd from "@/components/JsonLd";
import { BUSINESS_ID, pageGraph } from "@/lib/structuredData";

const ContactPage = () => {
  return (
    <div className='container mx-auto py-12 px-4 max-w-2xl'>
      <JsonLd
        graph={pageGraph({
          type: "ContactPage",
          path: "/kontakt",
          name: "Kontakt",
          description: "Kontakt zu den Umzugshelden in Drolshagen – Anfrage per Formular, Telefon oder E-Mail.",
          breadcrumbs: [
            { name: "Startseite", path: "/" },
            { name: "Kontakt", path: "/kontakt" },
          ],
          mainEntity: { "@id": BUSINESS_ID },
        })}
      />
      <h1 className='text-3xl font-bold mb-4'>Kontakt</h1>
      <p className='text-gray-600 mb-6'>
        Schreib uns eine Nachricht — wir melden uns innerhalb von 24 Stunden.
      </p>
      <ContactForm />
    </div>
  );
};

export default ContactPage;
