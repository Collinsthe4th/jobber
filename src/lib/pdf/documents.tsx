import "server-only";
import { Document, Page, Text, View, Link, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import type { CoverLetter, TailoredResume } from "@/lib/resume/types";

/*
 * One-column layout with standard section names and the built-in Helvetica font.
 * The PDF contains real text (not images), which applicant tracking systems can read.
 */
const s = StyleSheet.create({
  page: { paddingVertical: 32, paddingHorizontal: 40, fontFamily: "Helvetica", fontSize: 9.5, lineHeight: 1.3, color: "#111" },
  name: { fontSize: 18, fontFamily: "Helvetica-Bold", marginBottom: 2 },
  headline: { fontSize: 10.5, color: "#333", marginBottom: 3 },
  contact: { fontSize: 9, color: "#333", marginBottom: 8 },
  section: { marginTop: 7 },
  heading: {
    fontSize: 10,
    fontFamily: "Helvetica-Bold",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    borderBottomWidth: 0.75,
    borderBottomColor: "#999",
    paddingBottom: 1.5,
    marginBottom: 4,
  },
  row: { flexDirection: "row", justifyContent: "space-between" },
  itemTitle: { fontFamily: "Helvetica-Bold", fontSize: 10 },
  itemMeta: { fontSize: 9, color: "#444" },
  item: { marginBottom: 5 },
  bullet: { flexDirection: "row", marginTop: 1.5, paddingLeft: 4 },
  bulletDot: { width: 9 },
  bulletText: { flex: 1 },
  link: { color: "#111", textDecoration: "none" },
  letterPage: { paddingVertical: 56, paddingHorizontal: 64, fontFamily: "Helvetica", fontSize: 11, lineHeight: 1.5, color: "#111" },
  paragraph: { marginBottom: 10 },
});

const dates = (start?: string, end?: string) => [start, end].filter(Boolean).join(" - ");

function Bullets({ items }: { items: { text: string }[] }) {
  return (
    <>
      {items.map((b, i) => (
        <View key={i} style={s.bullet} wrap={false}>
          <Text style={s.bulletDot}>-</Text>
          <Text style={s.bulletText}>{b.text}</Text>
        </View>
      ))}
    </>
  );
}

function ResumeDocument({ r }: { r: TailoredResume }) {
  const contact = [r.basics.email, r.basics.phone, r.basics.location].filter(Boolean) as string[];
  const skills = r.skills.length > 0 && (
    <View style={s.section}>
      <Text style={s.heading}>Skills</Text>
      <Text>{r.skills.join(", ")}</Text>
    </View>
  );
  return (
    <Document title={`${r.basics.name} - Resume`} author={r.basics.name}>
      <Page size="A4" style={s.page}>
        <Text style={s.name}>{r.basics.name}</Text>
        {r.basics.headline ? <Text style={s.headline}>{r.basics.headline}</Text> : null}
        <Text style={s.contact}>
          {contact.join("  |  ")}
          {(r.basics.links ?? []).map((l, i) => (
            <Text key={i}>
              {contact.length || i ? "  |  " : ""}
              <Link src={l.url} style={s.link}>
                {l.url.replace(/^https?:\/\/(www\.)?/, "")}
              </Link>
            </Text>
          ))}
        </Text>

        {r.basics.summary ? (
          <View style={s.section}>
            <Text style={s.heading}>Summary</Text>
            <Text>{r.basics.summary}</Text>
          </View>
        ) : null}

        {r.layout === "skills_first" ? skills : null}

        {r.experience.length > 0 && (
          <View style={s.section}>
            <Text style={s.heading}>Experience</Text>
            {r.experience.map((e, i) => (
              <View key={i} style={s.item}>
                <View style={s.row}>
                  <Text style={s.itemTitle}>
                    {e.title}
                    {e.company ? `, ${e.company}` : ""}
                  </Text>
                  <Text style={s.itemMeta}>{dates(e.start, e.end)}</Text>
                </View>
                {e.location ? <Text style={s.itemMeta}>{e.location}</Text> : null}
                <Bullets items={e.bullets} />
              </View>
            ))}
          </View>
        )}

        {r.projects.length > 0 && (
          <View style={s.section}>
            <Text style={s.heading}>Projects</Text>
            {r.projects.map((p, i) => (
              <View key={i} style={s.item}>
                <Text style={s.itemTitle}>
                  {p.name}
                  {p.tech?.length ? <Text style={s.itemMeta}>{`  (${p.tech.join(", ")})`}</Text> : null}
                </Text>
                {p.description ? <Text>{p.description}</Text> : null}
                <Bullets items={p.bullets} />
              </View>
            ))}
          </View>
        )}

        {r.layout !== "skills_first" ? skills : null}

        {r.education.length > 0 && (
          <View style={s.section}>
            <Text style={s.heading}>Education</Text>
            {r.education.map((e, i) => (
              <View key={i} style={s.item}>
                <View style={s.row}>
                  <Text style={s.itemTitle}>{[e.qualification, e.field].filter(Boolean).join(", ") || e.institution}</Text>
                  <Text style={s.itemMeta}>{dates(e.start, e.end)}</Text>
                </View>
                {e.qualification || e.field ? <Text style={s.itemMeta}>{e.institution}</Text> : null}
                {e.details ? <Text>{e.details}</Text> : null}
              </View>
            ))}
          </View>
        )}

        {r.certifications.length > 0 && (
          <View style={s.section}>
            <Text style={s.heading}>Certifications</Text>
            <Text>{r.certifications.map((c) => [c.name, c.issuer, c.date].filter(Boolean).join(", ")).join("; ")}</Text>
          </View>
        )}
      </Page>
    </Document>
  );
}

function CoverLetterDocument({ letter, contact }: { letter: CoverLetter; contact: string[] }) {
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  return (
    <Document title={`${letter.signature} - Cover letter`} author={letter.signature}>
      <Page size="A4" style={s.letterPage}>
        <Text style={s.name}>{letter.signature}</Text>
        <Text style={[s.contact, { marginBottom: 20 }]}>{contact.join("  |  ")}</Text>
        <Text style={s.paragraph}>{today}</Text>
        <Text style={s.paragraph}>{letter.recipient}</Text>
        <Text style={s.paragraph}>{letter.greeting}</Text>
        {letter.paragraphs.map((p, i) => (
          <Text key={i} style={s.paragraph}>
            {p}
          </Text>
        ))}
        <Text style={{ marginTop: 8 }}>{letter.closing}</Text>
        <Text>{letter.signature}</Text>
      </Page>
    </Document>
  );
}

export function renderResumePdf(r: TailoredResume): Promise<Buffer> {
  return renderToBuffer(<ResumeDocument r={r} />);
}

export function renderCoverLetterPdf(letter: CoverLetter, contact: string[]): Promise<Buffer> {
  return renderToBuffer(<CoverLetterDocument letter={letter} contact={contact} />);
}
