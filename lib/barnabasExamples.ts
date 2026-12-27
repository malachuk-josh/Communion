// A devotional and two sermons for reference, put into the owner's own
// Journal the first time they open Barnabas, so there is something to look at
// before the first conversation. They are ordinary records: they can be read,
// listened to, worked on with him and removed like any other, and once put
// there they are never put there again.
//
// Their passages are written out by the same code his tools use, so every
// verse on the page comes from the text the app ships.

import { isOwner } from "@/lib/admin";
import { saveDevotional, saveSermon } from "@/lib/barnabas";
import { dayFrom, passagesFrom, pointFrom } from "@/lib/barnabasTools";
import type { DevotionalDay, OutlinePoint } from "@/lib/barnabasTypes";
import { db, keys } from "@/lib/db";

const ps23 = (from_verse: number, to_verse?: number) => ({
  book: "Psalms",
  chapter: 23,
  from_verse,
  to_verse,
});
const phil4 = (from_verse: number, to_verse?: number) => ({
  book: "Philippians",
  chapter: 4,
  from_verse,
  to_verse,
});

const DEVOTIONAL = {
  title: "The Shepherd Who Stays",
  summary:
    "Five days with the Shepherd of Psalm 23, for a season when you need to know you are not alone. An example of what Barnabas can build with you.",
  days: [
    {
      title: "I Shall Not Want",
      passage: ps23(1, 3),
      reflection: `David kept sheep before he kept a kingdom, so he knew what he was saying. A shepherd finds the pasture, finds the water, and stays awake so the flock can sleep. When David says “The Lord is my shepherd,” he puts himself on the other side of that work: the one who is led, fed and watched over.

Notice who is doing the verbs. He maketh me to lie down. He leadeth me. He restoreth my soul. Nothing in these three verses is something the sheep achieves. Rest here is given, and it is given by Someone who knows where the green pasture is when you do not.

“I shall not want” does not promise everything you would like. It says something about the Shepherd: with Him you will not lack what you truly need. And He leads in right paths “for his name's sake.” His care for you rests on His character, which is a far steadier thing than how well you followed yesterday.`,
      questions: [
        "Where are you trying to earn rest that the Shepherd is offering to give?",
        "What do you actually lack today, and what do you only fear lacking?",
        "He makes, He leads, He restores. Which of those do you most need this week?",
      ],
      prayer:
        "Lord, You are my Shepherd. I have been running as though the pasture depended on me. Lead me beside still waters today, and restore what is worn thin in me, for Your name's sake. Amen.",
    },
    {
      title: "Thou Art With Me",
      passage: ps23(4),
      reflection: `Something changes in this verse, and it is easy to miss. For three verses David has been talking about God: He makes, He leads, He restores. In the valley he stops talking about God and starts talking to Him: “for thou art with me.” The dark turned a description into a conversation.

The psalm does not say the path goes around the valley. It says through. The same Shepherd who led to green pastures is leading here, which means the valley is no proof that you took a wrong turn, or that He left.

And David does not say he will fear no evil because the valley is short, or because he is strong. The only reason he gives is presence. The rod drove off what threatened the flock; the staff guided a sheep and drew it back. Both are in the Shepherd's hands, and both are for you.`,
      questions: [
        "What valley are you in, or only just out of? Have you spoken to Him in it, or only about Him?",
        "What would change today if “thou art with me” were the truest thing about your situation?",
      ],
      prayer:
        "Lord, I do not ask You first to make the valley shorter. I ask to know that You are in it with me. Let Your rod and Your staff comfort me, and teach me to say “thou” in the dark. Amen.",
    },
    {
      title: "A Table and a House",
      passage: ps23(5, 6),
      reflection: `The picture changes from a field to a house. The Shepherd becomes a Host, and the sheep becomes a guest with a place set for him. The table is prepared “in the presence of mine enemies.” The enemies have not gone anywhere. God's welcome does not wait for the trouble to be over.

Oil on the head was how an honoured guest was received, and a cup that runs over belongs to a host who is not measuring. This is a good deal more than getting by.

Then the last verse looks behind and ahead. Behind: “goodness and mercy shall follow me.” The Hebrew word is stronger than our “follow”; it is the word for pursuing. All the days of your life, what is coming after you is His goodness. Ahead: “I will dwell in the house of the Lord for ever.” The psalm that began with a sheep in a pasture ends with a guest who never has to leave.`,
      questions: [
        "Where has God set a table for you before the trouble was over?",
        "Look back over the last year. Where can you see goodness and mercy on your trail?",
        "How does knowing where the road ends change the way you walk it today?",
      ],
      prayer:
        "Father, thank You that You do not wait for my enemies to leave before You welcome me. Open my eyes to the goodness and mercy that have followed me all my days, and keep my heart set on Your house. Amen.",
    },
    {
      title: "The Good Shepherd",
      passage: { book: "John", chapter: 10, from_verse: 11, to_verse: 15 },
      reflection: `About a thousand years after David wrote his psalm, Jesus stood in Jerusalem and said, “I am the good shepherd.” Everyone listening knew Psalm 23. He was taking to Himself the title David had given to the LORD.

Then He said what makes this Shepherd good: He “giveth his life for the sheep.” The hireling runs when the wolf comes, because the sheep are not his. The Shepherd stays, and staying costs Him everything. Jesus walked into the valley of the shadow of death Himself, at the cross, so that no one who belongs to Him would ever walk it alone.

And He says that He knows His sheep, “and am known of mine.” You are not a number in a flock. He sets His knowledge of you beside the way the Father knows the Son. That is how closely you are known, by the One who chose to lay down His life for you.`,
      questions: [
        "What does it mean to you that the Shepherd of Psalm 23 has a name and a cross?",
        "Where are you tempted to trust a hireling: something that will not stay when staying costs?",
      ],
      prayer:
        "Lord Jesus, Good Shepherd, You did not run. You laid down Your life for me, and You know me. Let me know Your voice today and follow where You lead. Amen.",
    },
    {
      title: "Until He Find It",
      passage: { book: "Luke", chapter: 15, from_verse: 4, to_verse: 7 },
      reflection: `Jesus told this story to people who were murmuring that He received sinners. A shepherd has a hundred sheep and loses one. He does not call ninety-nine a good result. He goes after the one “until he find it.” The search has no time limit.

Look at what the lost sheep brings to its own rescue: nothing. It does not find its way back. It is found, lifted, and carried home on the Shepherd's shoulders, and the one rejoicing is the Shepherd.

This is where the week has been heading. The Shepherd who provides, who stays in the valley, who lays down His life, is also the Shepherd who comes looking. If you have wandered, you are not left to work out the way back alone. Someone is already on the hillside, and He calls you to turn: heaven's joy is over “one sinner that repenteth.” And if you are safe in the fold, the story tells you how He feels about the one who is not there yet.`,
      questions: [
        "Have you been trying to find your own way back? What would it look like to let yourself be found?",
        "Who is the “one” you know that the Shepherd is out looking for? How will you pray for them this week?",
      ],
      prayer:
        "Lord, thank You for coming after me, and for rejoicing to carry me home. Turn my heart back to You wherever it has wandered, and give me Your heart for the one who is still far off. Amen.",
    },
  ],
};

const SERMONS = [
  {
    title: "The Peace That Stands Guard",
    passages: [phil4(4, 9)],
    big_idea:
      "God's peace guards the heart that brings everything to Him and sets its mind on what is His.",
    status: "drafting" as const,
    outline: [
      {
        text: "Rejoice in the Lord, because He is near",
        passage: phil4(4, 5),
        subpoints: [
          "Paul writes this in bonds (Philippians 1:13). The joy he commands does not come from his circumstances.",
          "“In the Lord” says where the joy is found: in who He is, which does not change when the news does.",
          "“The Lord is at hand.” Because He is near, we can be gentle with people and need not grasp.",
        ],
      },
      {
        text: "Pray about everything, with thanksgiving",
        passage: phil4(6, 7),
        subpoints: [
          "“Be careful for nothing” means be anxious for nothing. Paul's answer to worry is prayer, and he does not tell them to try harder to be calm.",
          "Thanksgiving belongs in the asking. It remembers what He has already done while we wait for what He will do.",
          "The promise is peace, which may or may not be the answer we asked for. “Keep” is a soldier's word: His peace stands guard over heart and mind.",
        ],
      },
      {
        text: "Set your mind on what is true and lovely",
        passage: phil4(8),
        subpoints: [
          "What we dwell on shapes what we feel. Paul gives a list to think through on purpose.",
          "“Think on these things” is a word for careful reckoning, the opposite of a passing glance.",
        ],
      },
      {
        text: "Put into practice what you have learned",
        passage: phil4(9),
        subpoints: [
          "Paul points to a life they have seen as well as words they have heard.",
          "Verse 7 promises the peace of God; verse 9 promises the God of peace. Obedience brings His company.",
        ],
      },
    ],
    illustrations: `Philippi was a Roman colony (Acts 16:12), settled with army veterans. When Paul says God's peace will “keep” their hearts, he uses the word for a garrison standing guard. His readers knew what a sentry looked like; he tells them there is one posted over their hearts.

A plain picture for verse 6: worry is carrying the thing around, and prayer is handing it over. The thing may weigh the same. Who is holding it has changed.

For verse 8: what we feed grows. Ask what the last hour before bed has been feeding, and what a week of Paul's list might feed in its place.`,
    application: `Still a draft. Ideas so far:

Give everyone a card. On one side, write the thing you are most anxious about. On the other, turn it into a request and add one thing you are thankful for. That is verse 6 in two minutes.

Suggest a week of verse 8: each evening, name one true thing, one lovely thing and one praiseworthy thing from the day.

Still to decide: whether to end on verse 7 (the peace of God) or verse 9 (the God of peace). Open this sermon with Barnabas and work it out together.`,
    closing: "",
  },
  {
    title: "The Shepherd Who Stays",
    passages: [{ book: "Psalms", chapter: 23 }],
    big_idea: "The Shepherd who leads you is the Shepherd who stays with you.",
    status: "ready" as const,
    outline: [
      {
        text: "He provides what you cannot find for yourself",
        passage: ps23(1, 3),
        subpoints: [
          "Every verb belongs to the Shepherd: He makes, He leads, He restores. Rest is given, not earned.",
          "“I shall not want” speaks of the Shepherd's sufficiency. It does not promise everything we would like.",
          "He leads “for his name's sake.” His care rests on His character, and so it does not rise and fall with our performance.",
        ],
      },
      {
        text: "He is present where you would not choose to go",
        passage: ps23(4),
        subpoints: [
          "The path goes through the valley, not around it. The valley is no evidence that He has left.",
          "The grammar shifts from “he” to “thou.” Trouble turns talking about God into talking to God.",
          "The only reason David gives for fearing no evil is presence: “for thou art with me.”",
        ],
      },
      {
        text: "He brings you all the way home",
        passage: ps23(5, 6),
        subpoints: [
          "The Shepherd becomes a Host, and the table is set while the enemies are still in view.",
          "Goodness and mercy “follow.” The Hebrew word means to pursue: grace is on your trail.",
          "The psalm ends in a house, for ever. The Shepherd's leading has a destination.",
        ],
      },
      {
        text: "The Shepherd has a name",
        passage: { book: "John", chapter: 10, from_verse: 11 },
        subpoints: [
          "Jesus takes David's title for the LORD to Himself: “I am the good shepherd.”",
          "The hireling runs when it costs him. The Good Shepherd stays, and it costs Him His life.",
          "Because He walked into death for the sheep, no one who is His walks that valley alone.",
        ],
      },
    ],
    illustrations: `Phillip Keller kept sheep for years before he wrote A Shepherd Looks at Psalm 23. He observed that sheep will not lie down while they are afraid, at odds with one another, pestered by insects, or hungry. A flock lying down is the picture of a shepherd who has seen to everything. Use it at the first point: “He maketh me to lie down” is about what He has already taken care of.

For the second point, a parent in a dark bedroom. A frightened child does not need the dark explained. The fear leaves when someone he trusts walks in and stays. The room is the same; the company is different.

For the third point, the difference between a guest and a resident. A guest watches the clock. David says he will dwell, and the stay has no end date.`,
    application: `Ask the congregation to name, silently, which part of the psalm they are living in this week: the pasture, the valley, or the table. Then give one step for each.

In the pasture: thank Him out loud. Seasons of rest are when we most easily forget who led us there.

In the valley: change the pronoun. Stop talking about God and say “thou.” Pray one honest sentence to Him today.

At the table, with enemies still in view: receive what He has set before you without waiting for the trouble to clear.

And for anyone who cannot yet say “my shepherd”: the Good Shepherd laid down His life for the sheep. Come to Him today.`,
    closing: `Read verse 6 slowly and let it be the last word: “Surely goodness and mercy shall follow me all the days of my life: and I will dwell in the house of the Lord for ever.” Then pray, thanking the Shepherd who provides, who stays, and who brings His own all the way home.`,
  },
];

/**
 * Put the reference devotional and sermons into the owner's Journal, once.
 * True when they were put there by this call.
 */
export async function seedExamples(userId: string): Promise<boolean> {
  if (!isOwner(userId)) return false;
  const kv = db();
  const key = keys.userBarnabas(userId);
  if ((await kv.hgetall(key))?.examples) return false;
  // counted first, so two requests arriving together cannot both do it
  if ((await kv.hincrby(key, "examples", 1)) !== 1) return false;

  const notes: string[] = [];
  for (const s of SERMONS) {
    const outline: OutlinePoint[] = [];
    for (const p of s.outline) outline.push(await pointFrom(p, "en", notes));
    await saveSermon(userId, {
      title: s.title,
      lang: "en",
      passages: await passagesFrom(s.passages, "en", notes),
      bigIdea: s.big_idea,
      outline,
      illustrations: s.illustrations,
      application: s.application,
      closing: s.closing,
      status: s.status,
      example: true,
    });
  }
  const days: DevotionalDay[] = [];
  for (const d of DEVOTIONAL.days) days.push(await dayFrom(d, "en", notes));
  await saveDevotional(userId, {
    title: DEVOTIONAL.title,
    summary: DEVOTIONAL.summary,
    lang: "en",
    days,
    example: true,
  });
  if (notes.length) console.warn("barnabas examples:", notes.join(" | "));
  return true;
}
