import React from 'react';

/** The term exactly as the server wrote it, in its own language whatever the app is in. */
export default function ConsentTerm({ term }) {
  return (
    <article lang={term.language} className="flex flex-col gap-4 rounded-xl border border-gray-700 p-5">
      <h3 className="text-lg font-bold text-white">{term.title}</h3>
      {term.sections.map(({ heading, body }) => (
        <section key={heading}>
          <h4 className="font-semibold text-white">{heading}</h4>
          <p className="mt-0.5 leading-relaxed text-gray-300">{body}</p>
        </section>
      ))}
    </article>
  );
}
