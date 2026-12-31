// "Finding Life": the gospel, told in one page, to read and to send.
//
// The words are Mount Greylock Baptist Church's own, from their page at
// mountgreylockbaptist.com/finding-life, used with their pastor's leave. The
// English is theirs as they wrote it, verses included, and is not to be
// reworded here: a change to it is theirs to make. The Spanish is Communion's
// translation of it, with its verses from the Reina Valera 1909 the app reads.

import type { Lang } from "@/lib/i18n";
import { SITE_URL } from "@/lib/site";

export interface TractVerse {
  text: string;
  ref: string;
  /** where it opens in The Word */
  at: { b: number; c: number; v: number };
}

export interface Tract {
  name: string;
  kicker: string;
  title: string;
  lead: string;
  /** under the film: what it is and how long it runs */
  film: string;
  questions: { label: string; heading: string; list: string[]; after: string[]; answer: string };
  made: { label: string; heading: string; body: string[]; verse: TractVerse };
  wrong: { label: string; heading: string; body: string[]; verse: TractVerse };
  news: { label: string; heading: string; body: string[]; verse: TractVerse };
  restored: { label: string; heading: string; list: string[]; after: string };
  response: { label: string; heading: string; body: string[]; verse: TractVerse };
  faith: { label: string; heading: string; body: string; prayer: string[] };
  help: { heading: string; body: string; text: string; visit: string };
  share: {
    button: string;
    title: string;
    scan: string;
    send: string;
    message: string;
    prompt: string;
  };
  card: { description: string; alt: string };
}

const en: Tract = {
  name: "Finding Life",
  kicker: "A message about purpose, life, and Jesus",
  title: "Finding the Life You Were Made For",
  lead: "We all carry deep questions about why we are here, what gives life meaning, and what happens after death. The Bible gives a clear and hope-filled answer.",
  film: "Watch the message · 2½ minutes",
  questions: {
    label: "The Big Questions",
    heading: "We all sense that life should mean something.",
    list: ["Why am I here?", "Is there a purpose to my life?", "What happens after death?"],
    after: [
      "If you have ever asked these questions, you are not alone. Throughout history, people have searched for answers through religions and philosophies of every kind.",
      "Maybe you have stopped looking for answers and simply live with the sense that something is missing.",
    ],
    answer: "You were created to live in an eternal relationship with God.",
  },
  made: {
    label: "You Were Made for More",
    heading: "You were created for a relationship with God.",
    body: [
      "The Bible teaches that your life has meaning, value, and purpose because you were created by God in His image.",
      "God designed you to live forever in a loving relationship with Him. This is the life you were made for.",
    ],
    verse: {
      text: "So God created man in His own image; in the image of God He created him; male and female He created them. Then God blessed them.",
      ref: "Genesis 1:27–28",
      at: { b: 1, c: 1, v: 27 },
    },
  },
  wrong: {
    label: "Something Went Wrong",
    heading: "Sin broke our relationship with God.",
    body: [
      "If we were created for a relationship with God, why does He seem distant, and why will we die? The Bible says that humanity lives in opposition to God. This opposition is called sin.",
      "We have all “sinned and fallen short of the glory of God.” We choose our own way instead of His.",
      "Sin’s damage reaches every part of life. It breaks our relationship with God, damages our relationships with others, and ultimately brings death and eternal separation from Him in a place known as Hell.",
    ],
    verse: {
      text: "For the wages of sin is death, but the gift of God is eternal life through Jesus Christ our Lord.",
      ref: "Romans 6:23",
      at: { b: 45, c: 6, v: 23 },
    },
  },
  news: {
    label: "The Good News",
    heading: "God did not leave us separated from Him.",
    body: [
      "Even though we have sinned, God still loves us. He demonstrated His love in the most extraordinary way imaginable: He stepped down from heaven and became a man—Jesus Christ.",
      "Multiple eyewitness accounts of Jesus’ life show that He was unlike any person who ever lived. He was truly God and truly man.",
    ],
    verse: {
      text: "For God so loved the world that He gave His only begotten Son, that whoever believes in Him should not perish but have everlasting life.",
      ref: "John 3:16",
      at: { b: 43, c: 3, v: 16 },
    },
  },
  restored: {
    label: "Jesus Came to Restore What Was Lost",
    heading: "Jesus made the way back to God.",
    list: [
      "Jesus lived the perfect life we could never live.",
      "He died on the cross to pay for our sin.",
      "He rose from the dead after three days.",
    ],
    after:
      "Jesus’ death and resurrection prove that He has power to give us eternal life and restore our relationship with God.",
  },
  response: {
    label: "Your Response",
    heading: "Will you turn to Jesus?",
    body: [
      "There is only one way to be restored to a right relationship with God, and that is through personal faith in Jesus Christ. The Bible calls this being “saved” or “born again.”",
      "You cannot be good enough or do enough religious deeds to earn your way to God. You must personally reach out to Jesus in faith.",
    ],
    verse: {
      text: "I am the way, the truth, and the life. No one comes to the Father except through Me.",
      ref: "John 14:6",
      at: { b: 43, c: 14, v: 6 },
    },
  },
  faith: {
    label: "Place Your Faith in Jesus",
    heading: "You can pray to God in faith.",
    body: "When you place your faith in Jesus, you enter into the personal relationship with God that you were created for.",
    prayer: [
      "Dear God, I admit that I am a sinner separated from You.",
      "I believe that Jesus died and rose again for me.",
      "Right now, I place my faith in Jesus alone.",
      "Please forgive me, and please give me the life I was made for. Amen.",
    ],
  },
  help: {
    heading: "Have Questions?",
    body: "We’d love to help you plan your visit, answer your questions, or arrange transportation to church.",
    text: "Text Us",
    visit: "Plan Your Visit",
  },
  share: {
    button: "Share Finding Life",
    title: "Share the Gospel",
    scan: "Show this to someone: they point their phone’s camera at it, and Finding Life opens.",
    send: "Send the link",
    message: "I wanted to share this with you. It’s about finding the life you were made for.",
    prompt: "Know someone who needs to hear this?",
  },
  card: {
    description:
      "Why am I here? What happens after death? The Bible gives a clear and hope-filled answer.",
    alt: "Finding Life: a message about purpose, life, and Jesus",
  },
};

const es: Tract = {
  name: "Encuentra la vida",
  kicker: "Un mensaje sobre el propósito, la vida y Jesús",
  title: "Encuentra la vida para la que fuiste creado",
  lead: "Todos llevamos dentro preguntas profundas: por qué estamos aquí, qué le da sentido a la vida y qué sucede después de la muerte. La Biblia da una respuesta clara y llena de esperanza.",
  film: "Mira el mensaje · 2 minutos y medio (en inglés)",
  questions: {
    label: "Las grandes preguntas",
    heading: "Todos sentimos que la vida debe tener un significado.",
    list: ["¿Por qué estoy aquí?", "¿Tiene mi vida un propósito?", "¿Qué sucede después de la muerte?"],
    after: [
      "Si alguna vez te has hecho estas preguntas, no estás solo. A lo largo de la historia, las personas han buscado respuestas en religiones y filosofías de toda clase.",
      "Quizás has dejado de buscar respuestas y simplemente vives con la sensación de que algo falta.",
    ],
    answer: "Fuiste creado para vivir en una relación eterna con Dios.",
  },
  made: {
    label: "Fuiste hecho para algo más",
    heading: "Fuiste creado para tener una relación con Dios.",
    body: [
      "La Biblia enseña que tu vida tiene significado, valor y propósito porque Dios te creó a su imagen.",
      "Dios te diseñó para vivir para siempre en una relación de amor con Él. Esta es la vida para la que fuiste creado.",
    ],
    verse: {
      text: "Y crió Dios al hombre á su imagen, á imagen de Dios lo crió; varón y hembra los crió. Y los bendijo Dios.",
      ref: "Génesis 1:27–28",
      at: { b: 1, c: 1, v: 27 },
    },
  },
  wrong: {
    label: "Algo salió mal",
    heading: "El pecado rompió nuestra relación con Dios.",
    body: [
      "Si fuimos creados para tener una relación con Dios, ¿por qué parece distante, y por qué vamos a morir? La Biblia dice que la humanidad vive en oposición a Dios. Esa oposición se llama pecado.",
      "Todos hemos pecado y estamos destituidos de la gloria de Dios. Escogemos nuestro propio camino en lugar del suyo.",
      "El daño del pecado alcanza cada parte de la vida. Rompe nuestra relación con Dios, daña nuestras relaciones con los demás y, al final, trae la muerte y la separación eterna de Él en un lugar conocido como el infierno.",
    ],
    verse: {
      text: "Porque la paga del pecado es muerte: mas la dádiva de Dios es vida eterna en Cristo Jesús Señor nuestro.",
      ref: "Romanos 6:23",
      at: { b: 45, c: 6, v: 23 },
    },
  },
  news: {
    label: "La buena noticia",
    heading: "Dios no nos dejó separados de Él.",
    body: [
      "Aunque hemos pecado, Dios todavía nos ama. Demostró su amor de la manera más extraordinaria que se pueda imaginar: descendió del cielo y se hizo hombre, Jesucristo.",
      "Varios relatos de testigos oculares de la vida de Jesús muestran que fue distinto de toda persona que haya vivido. Era verdaderamente Dios y verdaderamente hombre.",
    ],
    verse: {
      text: "Porque de tal manera amó Dios al mundo, que ha dado á su Hijo unigénito, para que todo aquel que en él cree, no se pierda, mas tenga vida eterna.",
      ref: "Juan 3:16",
      at: { b: 43, c: 3, v: 16 },
    },
  },
  restored: {
    label: "Jesús vino a restaurar lo que se había perdido",
    heading: "Jesús abrió el camino de regreso a Dios.",
    list: [
      "Jesús vivió la vida perfecta que nosotros nunca podríamos vivir.",
      "Murió en la cruz para pagar por nuestro pecado.",
      "Resucitó de los muertos después de tres días.",
    ],
    after:
      "La muerte y la resurrección de Jesús demuestran que Él tiene poder para darnos vida eterna y restaurar nuestra relación con Dios.",
  },
  response: {
    label: "Tu respuesta",
    heading: "¿Te volverás a Jesús?",
    body: [
      "Hay un solo camino para ser restaurado a una relación correcta con Dios, y es por medio de la fe personal en Jesucristo. La Biblia llama a esto ser “salvo” o “nacer de nuevo”.",
      "No puedes ser lo bastante bueno ni hacer suficientes obras religiosas para ganarte el camino a Dios. Debes acudir personalmente a Jesús con fe.",
    ],
    verse: {
      text: "Yo soy el camino, y la verdad, y la vida: nadie viene al Padre, sino por mí.",
      ref: "Juan 14:6",
      at: { b: 43, c: 14, v: 6 },
    },
  },
  faith: {
    label: "Pon tu fe en Jesús",
    heading: "Puedes orar a Dios con fe.",
    body: "Cuando pones tu fe en Jesús, entras en la relación personal con Dios para la que fuiste creado.",
    prayer: [
      "Querido Dios, reconozco que soy un pecador separado de Ti.",
      "Creo que Jesús murió y resucitó por mí.",
      "Ahora mismo pongo mi fe solamente en Jesús.",
      "Por favor, perdóname y dame la vida para la que fui creado. Amén.",
    ],
  },
  help: {
    heading: "¿Tienes preguntas?",
    body: "Nos encantaría ayudarte a planear tu visita, responder tus preguntas o coordinar transporte a la iglesia.",
    text: "Escríbenos",
    visit: "Planea tu visita",
  },
  share: {
    button: "Comparte Encuentra la vida",
    title: "Comparte el evangelio",
    scan: "Muéstraselo a alguien: apunta la cámara de su teléfono al código, y se abre Encuentra la vida.",
    send: "Enviar el enlace",
    message: "Quería compartir esto contigo. Habla de encontrar la vida para la que fuiste creado.",
    prompt: "¿Conoces a alguien que necesita escuchar esto?",
  },
  card: {
    description:
      "¿Por qué estoy aquí? ¿Qué sucede después de la muerte? La Biblia da una respuesta clara y llena de esperanza.",
    alt: "Encuentra la vida: un mensaje sobre el propósito, la vida y Jesús",
  },
};

export const FINDING_LIFE: Record<Lang, Tract> = { en, es };

/** Each language has an address of its own, so its link carries its own card. */
export const findingLifePath = (lang: Lang) => (lang === "es" ? "/finding-life/es" : "/finding-life");
export const findingLifeUrl = (lang: Lang) => `${SITE_URL}${findingLifePath(lang)}`;

/** The church whose message this is. */
export const CHURCH = {
  name: "Mount Greylock Baptist Church",
  street: "35 Notch Rd.",
  town: "North Adams, MA 01247",
  phone: "413-662-2107",
  tel: "tel:+14136622107",
  sms: "sms:+18883760962?&body=church",
  site: "https://mountgreylockbaptist.com/",
  visit: "https://mountgreylockbaptist.com/new-to-mgbc/",
};
