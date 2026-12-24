// Generated from docs/legal by `bun run legal` in apps/web-dashboard. Do not edit.
export type LegalPageName = "terms" | "privacy" | "guidelines" | "copyright";
export interface LegalBlock {
  text?: string;
  list?: string[];
}
export interface LegalPage {
  title: string;
  sections: { heading: string | null; blocks: LegalBlock[] }[];
}

/** Stored with each acceptance of the terms. */
export const LEGAL_VERSION = "2026-12-24-draft";
/** False until a lawyer has checked the texts. The pages then say that they are drafts. */
export const LEGAL_REVIEWED: boolean = false;
/** Where people can write to us, or null while no address is set. */
export const CONTACT_EMAIL: string | null = null;

export const LEGAL_PAGES: Record<LegalPageName, LegalPage> = {
  terms: {
    title: "Terms of Use",
    sections: [
      {
        heading: null,
        blocks: [
          {
            text: "These terms are the agreement between you and BeatHUB. Please read them before you create an account.",
          },
        ],
      },
      {
        heading: "Who we are",
        blocks: [
          {
            text: "[Legal name and address, added before launch] runs BeatHUB. You can reach us at [contact address, added before launch].",
          },
        ],
      },
      {
        heading: "Your account",
        blocks: [
          {
            list: [
              "You must be 16 or older.",
              "Use your own email address and keep access to it safe.",
              "One person may not pretend to be another.",
              "You can delete your account at any time in Settings.",
            ],
          },
        ],
      },
      {
        heading: "Your music stays yours",
        blocks: [
          {
            text: "You keep every right you have in what you upload. You give us only the permission we need to run BeatHUB: to store your content, convert it to other formats, show it, play it to other people here, and make previews. This permission is free, covers the whole world, and is not exclusive. It ends when you delete the content, except for copies that somebody bought.",
          },
          {
            text: "A demo recorded on your beat may stay on BeatHUB as long as the beat does. If you delete the beat, demos on it are deleted too.",
          },
        ],
      },
      {
        heading: "What you promise when you upload",
        blocks: [
          {
            list: [
              "You made it, or you have permission from everyone who did. This includes co-producers, singers, labels and publishers.",
              "You declare every sample. A sample must be royalty free for this use, or cleared with its owner.",
              "Finding a sound online, crediting the artist or changing the pitch does not give you the right to use it.",
            ],
          },
          {
            text: "If you upload something you have no rights to, you are responsible for the claims that follow.",
          },
        ],
      },
      {
        heading: "What is not allowed",
        blocks: [
          {
            text: "The Community Rules are part of these terms. They say what we remove, and why.",
          },
        ],
      },
      {
        heading: "Buying and selling",
        blocks: [
          {
            list: [
              "The person who lists a beat, kit or service sells it. BeatHUB provides the place and is not the seller.",
              "What you may do with a purchase is written in the license you choose at checkout.",
              "If you sell as a business, consumer law applies to you, and you must say that you are a business.",
              "When you buy a digital file from a business in the EU, you normally have 14 days to change your mind. You lose this right once the download starts, if you agreed to that at checkout.",
              "Fees and payout times will be shown before payments open.",
            ],
          },
        ],
      },
      {
        heading: "Moderation",
        blocks: [
          {
            list: [
              "Text you write is checked by a word filter before it is posted.",
              "People can report content. A person decides what happens to it. A computer never decides alone.",
              "We can remove content, warn you or suspend your account. We tell you the reason, unless the law forbids it.",
              "You can appeal every decision once, within six months, in Settings. If you cannot sign in, write to [contact address, added before launch]. You can also go to court.",
              "Accounts that repeatedly break copyright are suspended. Three confirmed claims within 12 months normally lead to this.",
              "People who keep sending false reports or false claims can lose the right to send them.",
            ],
          },
        ],
      },
      {
        heading: "How the feed is ordered",
        blocks: [
          {
            text: "Drops shows newer posts first, and raises posts that many people finish, like, save or share. It also uses the genres and tempos you play, and who you follow. Posts you already heard move down. Following shows only people you follow, newest first. Nobody can pay to appear higher.",
          },
        ],
      },
      {
        heading: "If something goes wrong",
        blocks: [
          {
            text: "We work to keep BeatHUB running, but we cannot promise that it never stops or loses a file. Keep your own copy of your music. Nothing in these terms limits rights the law gives you as a consumer, or our responsibility for harm we cause on purpose or through serious carelessness.",
          },
        ],
      },
      {
        heading: "Changes and law",
        blocks: [
          {
            text: "We tell you in the app before an important change applies. If you disagree, you can delete your account. Romanian law applies. If you are a consumer, you also keep the protection of the law where you live, and you can use the courts there.",
          },
        ],
      },
    ],
  },
  privacy: {
    title: "Privacy Policy",
    sections: [
      {
        heading: null,
        blocks: [
          {
            text: "This page explains what BeatHUB stores about you, why, and what you can do about it.",
          },
        ],
      },
      {
        heading: "Who is responsible",
        blocks: [
          {
            text: "[Legal name and address, added before launch] runs BeatHUB and decides how your data is used. Write to [contact address, added before launch] with any question about your data.",
          },
        ],
      },
      {
        heading: "What we store",
        blocks: [
          {
            list: [
              "Your account: email address, or the private relay address Apple gives us, when you signed up, and the version of the terms you accepted.",
              "Your phone's notification address, if you allow notifications.",
              "Your sign-ins: time, IP address and the kind of device or app.",
              "Your profile: name, handle, photo, bio, location if you write one, and music links.",
              "What you post: beats, demos, videos, covers, listings, comments and messages, with their details.",
              "What you do: likes, saves, follows, shares, and which posts you play and for how long.",
              "What you buy and sell: the listing, the price, the name on the licence and when files were downloaded.",
              "Safety records: people you block or mute, reports you send, decisions about your content and your appeals.",
              "What you confirm about your rights when you upload, including the samples you declare.",
              "Feedback you send us from the app, with your app version.",
              "What you leave on our website to join the demo: your name, your email address, a link if you add one, and our answer.",
            ],
          },
          {
            text: "We do not store your password, because there is none. We do not ask for your phone number, contacts or exact location.",
          },
        ],
      },
      {
        heading: "Why we use it",
        blocks: [
          {
            list: [
              "To run your account and show your content to the people you share it with. This is needed for our agreement with you.",
              "To order the feed. We use what you play, like, save and follow. This is our legitimate interest in showing you music you care about. You can object to it.",
              "To keep people safe, stop abuse and handle copyright claims. This is our legitimate interest, and in some cases a legal duty.",
              "To send you sign-in codes and notices about your account.",
              "To decide who joins the demo and write back to people who asked to. You asked us to, and you can take that back at any time.",
            ],
          },
          { text: "We do not sell your data and we show no ads." },
        ],
      },
      {
        heading: "Who can see it",
        blocks: [
          {
            list: [
              "Your profile, posts, listings and comments are visible to everyone who uses BeatHUB, except people you block.",
              "Messages are visible to the people in the conversation. If one of them reports a message, our moderators see that message.",
              "Moderators see reported content and who reported it. The person you report is never told who did it.",
            ],
          },
        ],
      },
      {
        heading: "Who works for us",
        blocks: [
          {
            list: [
              "Supabase stores the database, sign-ins and files, on servers in Ireland.",
              "Apple handles Sign in with Apple.",
              "Expo, Apple and Google deliver notifications to phones.",
              "Our email provider sends sign-in codes. Its name will be added here before launch.",
              "Stripe takes payments. If you sell, Stripe also checks your identity and pays you out. We never see your full card number or your identity documents.",
            ],
          },
          {
            text: "If a provider handles data outside the European Economic Area, we rely on the safeguards the GDPR requires, such as the standard contractual clauses.",
          },
          {
            text: "We also give data to authorities when the law requires it.",
          },
        ],
      },
      {
        heading: "How long we keep it",
        blocks: [
          {
            list: [
              "Your account and content: until you delete them.",
              "A request to join the demo: until you ask us to delete it, or delete the account with the same address.",
              "Uploaded files: removed from storage shortly after you delete the post or the account.",
              "Reports: two years after they are handled. If you delete your account, your name, your note and your reported words are removed from them at once.",
              "Takedown notices: three years after they are handled, in case of a legal claim.",
              "The log of moderator actions: kept, with account numbers only and no names or addresses.",
              "Records of payments and licences: as long as tax law requires, and as long as a buyer needs their licence. A file that someone bought stays available to them, even if you delete your account.",
            ],
          },
        ],
      },
      {
        heading: "Your rights",
        blocks: [
          { text: "You can do these yourself in Settings:" },
          {
            list: [
              "See and download a copy of your data.",
              "Correct your profile.",
              "Delete your account.",
            ],
          },
          {
            text: "You can also ask us to limit how we use your data, object to that use, or explain an automated result. No decision about your account is made by a computer alone. We answer within one month.",
          },
          {
            text: "You can complain to a data protection authority. In Romania this is ANSPDCP, at dataprotection.ro.",
          },
        ],
      },
      {
        heading: "Age",
        blocks: [
          {
            text: "BeatHUB is for people aged 16 or older. If we learn that someone is younger, we delete the account.",
          },
        ],
      },
      {
        heading: "Changes",
        blocks: [
          {
            text: "If we change something important, we tell you in the app before it applies.",
          },
        ],
      },
    ],
  },
  guidelines: {
    title: "Community Rules",
    sections: [
      {
        heading: null,
        blocks: [
          {
            text: "BeatHUB is for making music together. These rules apply to posts, comments, messages, profiles and listings.",
          },
        ],
      },
      {
        heading: "Do not post",
        blocks: [
          {
            list: [
              "Anything sexual that involves someone under 18. We remove it, close the account and report it to the police.",
              "Threats, or calls for violence.",
              "Attacks on people for their ethnicity, religion, disability, gender or sexuality.",
              "Harassment, including private information about someone else.",
              "Porn or nudity.",
              "Encouragement of suicide or self-harm.",
              "Music, samples, artwork or videos you have no right to use.",
              "Fake identities, scams or stolen accounts.",
              "Spam, such as the same comment again and again, or bought plays and follows.",
              "Anything else that is illegal.",
            ],
          },
          {
            text: "Lyrics can be dark, explicit or angry. We look at the context, and strong language alone is not a reason to remove a song. Slurs aimed at people are.",
          },
        ],
      },
      {
        heading: "Report and block",
        blocks: [
          {
            text: "Use Report on any post, comment, message, listing or profile. The person is not told who reported them. We aim to look at every report within 24 hours.",
          },
          {
            text: "Use Block to stop someone from seeing you, following you or writing to you.",
          },
          {
            text: "If someone is in danger, call the emergency number first. In the EU this is 112.",
          },
        ],
      },
      {
        heading: "What happens next",
        blocks: [
          {
            list: [
              "We may do nothing, if the rules are not broken.",
              "We may remove the content.",
              "We may warn the person or suspend the account.",
            ],
          },
          {
            text: "You can read each decision about you, with its reason, in Settings, and appeal it there once.",
          },
        ],
      },
    ],
  },
  copyright: {
    title: "Copyright",
    sections: [
      {
        heading: null,
        blocks: [
          {
            text: "You can only upload music, samples, pictures and videos you have the right to use. This page explains how to report a copy of your work, and what to do if yours was removed by mistake.",
          },
        ],
      },
      {
        heading: "Report a copy of your work",
        blocks: [
          {
            text: 'Use the takedown form on our website, at /legal/takedown. You do not need an account. If you have one, you can also report the post in the app and choose "Uses music without permission", but the form gives us what we need to act quickly:',
          },
          {
            list: [
              "Your name and email address, and whether you own the work or act for the owner.",
              "The work that was copied.",
              "Where the copy is on BeatHUB, such as a link, or the handle and title.",
              "Why you believe its use is not allowed by you, your agent or the law.",
              "Your statement that this is accurate and made in good faith, with your name as signature.",
            ],
          },
          {
            text: "You get a reference number to check the result. A person reads every notice. If it holds up, we remove the content and tell the person who posted it.",
          },
          {
            text: "Claims that are knowingly false can make you responsible for the damage they cause.",
          },
        ],
      },
      {
        heading: "If your content was removed",
        blocks: [
          {
            text: "You see the decision and its reason in Settings, under Decisions about you. You can appeal once, within six months. Tell us why you have the right to use the work, for example:",
          },
          {
            list: [
              "You made it, or you have a license.",
              "The sample is royalty free or cleared.",
              "The law allows this use, such as quotation, criticism, review, parody or pastiche.",
            ],
          },
          {
            text: "A person looks at the appeal again. If you are right, the content comes back and the strike is removed.",
          },
        ],
      },
      {
        heading: "Repeated copyright claims",
        blocks: [
          {
            text: "Each confirmed claim is a strike on the account for 12 months. After three strikes, we normally suspend the account.",
          },
        ],
      },
    ],
  },
};
