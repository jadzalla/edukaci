interface Question {
  id: string;
  type: "open" | "mcq";
  question: string;
  choices?: string[];
  maxScore: number;
}

interface Props {
  question: Question;
  index: number;
  value: string;
  onChange: (questionId: string, value: string) => void;
  showResult?: boolean;
  isCorrect?: boolean | null;
  explanation?: string;
}

export function QuestionCard({
  question, index, value, onChange, showResult, isCorrect, explanation
}: Props) {
  return (
    <div className={`rounded-xl border p-4 mb-3 ${
      showResult
        ? isCorrect === true ? "border-green-300 bg-green-50"
        : isCorrect === false ? "border-red-300 bg-red-50"
        : "border-amber-200 bg-amber-50"
        : "border-gray-200 bg-white"
    }`}>
      <div className="flex justify-between items-start mb-2 gap-2">
        <p className="text-sm font-medium text-gray-800 flex-1">
          <span className="text-gray-400 mr-1">{index}.</span>
          {question.question}
        </p>
        <span className="text-xs text-gray-400 shrink-0">{question.maxScore} pt{question.maxScore > 1 ? "s" : ""}</span>
      </div>

      {question.type === "mcq" && question.choices ? (
        <div className="space-y-1.5">
          {question.choices.map((choice) => {
            const letter = choice.charAt(0);
            const selected = value === letter;
            return (
              <button
                key={letter}
                disabled={showResult}
                onClick={() => onChange(question.id, letter)}
                className={`w-full text-left text-sm px-3 py-2 rounded-lg border ${
                  selected
                    ? showResult
                      ? isCorrect ? "bg-green-200 border-green-400 text-green-900"
                                  : "bg-red-200 border-red-400 text-red-900"
                      : "bg-green-100 border-green-500 text-green-800"
                    : "border-gray-200 text-gray-700"
                } disabled:cursor-default`}
              >
                {choice}
              </button>
            );
          })}
        </div>
      ) : (
        <textarea
          value={value}
          onChange={(e) => onChange(question.id, e.target.value)}
          disabled={showResult}
          rows={3}
          placeholder="Ta réponse…"
          lang="fr"
          spellCheck
          className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 resize-none focus:outline-none focus:border-green-500 disabled:opacity-60"
        />
      )}

      {showResult && explanation && (
        <div className="mt-2 text-xs text-gray-600 bg-white/70 rounded-lg px-3 py-2 border border-gray-100">
          <span className="font-medium">Explication : </span>{explanation}
        </div>
      )}
    </div>
  );
}
