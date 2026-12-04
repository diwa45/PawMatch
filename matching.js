// All scores are prototype estimates, not a prediction of an individual dog.
const questions = [
  {
    key: "home",
    label: "What kind of home do you live in?",
    options: ["Apartment", "House without a yard", "House with a yard"],
  },
  {
    key: "exercise",
    label: "How much daily exercise can you provide?",
    options: ["Up to 30 minutes", "30–60 minutes", "More than 60 minutes"],
  },
  {
    key: "training",
    label: "How much time can you dedicate to training?",
    options: [
      "A little each day",
      "Regular daily sessions",
      "Lots of time and mental stimulation",
    ],
  },
  {
    key: "grooming",
    label: "How much grooming are you comfortable with?",
    options: [
      "Minimal brushing",
      "Regular brushing",
      "Frequent grooming or professional visits",
    ],
  },
  {
    key: "shedding",
    label: "How much shedding can you tolerate?",
    options: ["Very little", "Some", "A lot"],
  },
  {
    key: "noise",
    label: "How much barking can your household tolerate?",
    options: ["Very little", "Some", "Frequent barking"],
  },
  {
    key: "experience",
    label: "What is your experience with dogs?",
    options: ["First-time owner", "Some experience", "Very experienced"],
  },
  {
    key: "children",
    label: "Are there children in your household?",
    options: ["Yes", "No"],
  },
  { key: "pets", label: "Do you have other pets?", options: ["Yes", "No"] },
];
function validateAnswers(answers) {
  return (
    answers &&
    typeof answers === "object" &&
    !Array.isArray(answers) &&
    questions.every(
      (q) =>
        Number.isInteger(answers[q.key]) &&
        answers[q.key] >= 0 &&
        answers[q.key] < q.options.length,
    )
  );
}
function matchBreeds(breeds, a) {
  return breeds
    .map((b) => {
      const checks = [
        [
          a.home > 0 || b.apartment,
          15,
          "Living space looks suitable.",
          "Apartment living may be challenging.",
        ],
        [
          a.exercise >= b.exercise,
          25,
          "Your exercise availability meets the estimated need.",
          "This breed may need more daily exercise.",
        ],
        [
          a.training >= b.training,
          15,
          "Your training availability is a good fit.",
          "Allow more time for training and mental stimulation.",
        ],
        [
          a.grooming >= b.grooming,
          10,
          "Grooming needs fit your preference.",
          "Grooming may require more time or cost.",
        ],
        [
          a.shedding >= b.shedding,
          10,
          "Shedding fits your tolerance.",
          "Expect more shedding than you prefer.",
        ],
        [
          a.noise >= b.noise,
          10,
          "Typical barking fits your tolerance.",
          "Barking could be a concern.",
        ],
        [
          a.experience >= b.experience,
          15,
          "Your experience fits the estimated handling needs.",
          "Extra training support or experience may help.",
        ],
      ];
      if (a.children === 0)
        checks.push([
          b.children,
          10,
          "May suit a family with careful supervision.",
          "Discuss child compatibility with the shelter.",
        ]);
      if (a.pets === 0)
        checks.push([
          b.pets,
          10,
          "May adapt to other pets with introductions.",
          "Careful individual assessment around other pets is important.",
        ]);
      const total = checks.reduce((sum, c) => sum + c[1], 0);
      const earned = checks.reduce((sum, c) => sum + (c[0] ? c[1] : 0), 0);
      return {
        breed: b,
        score: Math.round((100 * earned) / total),
        strengths: checks.filter((c) => c[0]).map((c) => c[2]),
        challenges: checks.filter((c) => !c[0]).map((c) => c[3]),
      };
    })
    .sort(
      (a, b) => b.score - a.score || a.breed.name.localeCompare(b.breed.name),
    );
}
module.exports = { questions, validateAnswers, matchBreeds };
