"""Build original sample guides and extract the exact PDF text for study tools.

Run with reportlab and pypdf installed. Poppler renders the page previews.
"""
from pathlib import Path
import json
import re
import shutil
import subprocess
import sys

sys.path.insert(0, str(Path('tmp/pdf-deps').resolve()))
from pypdf import PdfReader
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.pagesizes import A4
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle

OUT = Path('output/pdf')
OUT.mkdir(parents=True, exist_ok=True)
PURPLE = colors.HexColor('#7945e8')
INK = colors.HexColor('#272238')
MUTED = colors.HexColor('#756a84')
WASH = colors.HexColor('#f2ecfc')
BODY = ParagraphStyle('body', fontName='Helvetica', fontSize=10.5, leading=15.6, textColor=INK, spaceAfter=8)
TITLE = ParagraphStyle('title', fontName='Helvetica-Bold', fontSize=27, leading=32, textColor=INK, spaceAfter=12)
SUBTITLE = ParagraphStyle('subtitle', parent=BODY, textColor=MUTED, fontSize=11, leading=16, spaceAfter=18)
HEADING = ParagraphStyle('heading', fontName='Helvetica-Bold', fontSize=12, leading=17, textColor=PURPLE, spaceBefore=12, spaceAfter=6)
LABEL = ParagraphStyle('label', fontName='Helvetica-Bold', fontSize=9, leading=13, textColor=PURPLE, spaceAfter=12)

GUIDES = [
    dict(id='sample-bio', slug='cell-biology', name='Biology - The world inside a cell',
         title='The world inside a cell', subject='BIOLOGY', subtitle='A clear introduction to cell structures and the jobs they do.',
         sections=[
             ('Cells and their boundaries', [
                 'Cells are the basic structural and functional units of living organisms. A unicellular organism performs its life processes in one cell, while a multicellular organism has many cells that can specialize in different tasks.',
                 'The cell membrane is a selectively permeable boundary that controls the movement of substances into and out of a cell. In plant cells, a cell wall outside the membrane provides additional structural support and protection.'
             ]),
             ('Instructions, energy and transport', [
                 'The nucleus contains most of a eukaryotic cell\'s genetic material, called DNA. Genes carry instructions used to make proteins. Ribosomes build proteins by translating the information carried in messenger RNA.',
                 'Mitochondria produce most of the ATP used by many eukaryotic cells during aerobic cellular respiration. ATP transfers chemical energy to processes such as active transport, movement and the synthesis of molecules.',
                 'The rough endoplasmic reticulum has attached ribosomes and helps produce proteins for secretion or membranes. The Golgi apparatus modifies, sorts and packages many of these proteins for delivery to their destinations.'
             ]),
             ('Plant cells and useful comparisons', [
                 'Chloroplasts in photosynthetic plant cells convert light energy into chemical energy during photosynthesis. A large central vacuole stores water and dissolved substances; its pressure helps keep many plant cells firm.',
                 'Plant and animal cells both have cell membranes, nuclei, mitochondria and ribosomes. A cell wall and chloroplasts are characteristic of plant cells, although not every plant cell contains chloroplasts.'
             ])
         ],
         takeaway='Follow one protein: DNA instructions are copied into RNA, ribosomes build the protein, and the endoplasmic reticulum and Golgi help process and deliver it.',
         questions=['What is the difference between the cell membrane and the cell wall?', 'How do ribosomes and mitochondria support different cellular needs?', 'Which structures help explain the differences between plant and animal cells?']),
    dict(id='sample-physics', slug='newtons-laws', name='Physics - Motion and Newton\'s laws',
         title='Motion and Newton\'s laws', subject='PHYSICS', subtitle='Understand forces, acceleration and the relationships behind motion.',
         sections=[
             ('Describe the motion first', [
                 'Displacement describes the change in position of an object and includes direction. Velocity is the rate of change of displacement with time. Acceleration is the rate of change of velocity with time; an object can accelerate by changing speed, direction, or both.',
                 'A force is an interaction that can change an object\'s motion. The net force is the vector sum of all the external forces acting on the object. Balanced forces produce zero net force, even when several individual forces are present.'
             ]),
             ('Three laws, one connected picture', [
                 'Newton\'s first law states that an object remains at rest or moves with constant velocity unless a nonzero net external force acts on it. Inertia is an object\'s resistance to a change in its velocity.',
                 'Newton\'s second law relates net force, mass and acceleration: F = ma for constant mass. Acceleration points in the direction of the net force. For the same mass, doubling the net force doubles the acceleration.',
                 'Newton\'s third law states that two interacting objects exert forces on each other that are equal in magnitude and opposite in direction. These forces act on different objects, so they do not cancel in the force diagram for a single object.'
             ]),
             ('Apply the ideas', [
                 'If a 2 kg cart experiences a net force of 6 N, its acceleration is 3 m/s squared because a = F/m. If friction reduces the net force to 4 N, the same cart accelerates at 2 m/s squared.',
                 'Momentum equals mass multiplied by velocity. The total momentum of an isolated system remains constant when no net external force acts on it. Friction opposes relative sliding or the tendency to slide between surfaces.'
             ])
         ],
         takeaway='Draw a force diagram for one object. Add forces with their directions, find the net force, and then use F = ma. Equal and opposite third-law forces belong to different objects.',
         questions=['Can an object move when the net force on it is zero?', 'What happens to acceleration if mass doubles while net force stays the same?', 'Why do action-reaction forces not cancel on a single-object force diagram?']),
    dict(id='sample-study', slug='learning-how-to-learn', name='Learning how to learn',
         title='Learning how to learn', subject='STUDY SKILLS', subtitle='A practical guide to recall, spaced review and deliberate practice.',
         sections=[
             ('Retrieve, then check', [
                 'Active recall means retrieving information from memory before looking at the source. After reading a short section, close the document and explain its main idea in your own words. Then reopen the source to check accuracy and fill gaps.',
                 'Practice testing gives you evidence about what you can retrieve. A wrong answer can identify a useful revision target. Review the explanation, correct your reasoning, and attempt a similar question later.'
             ]),
             ('Space and connect your practice', [
                 'Spaced repetition distributes review across separate study sessions rather than concentrating every repetition in one sitting. Review a new concept again after a delay and adjust the interval to match how well you can retrieve it.',
                 'Interleaving mixes related topics or problem types during practice. Choosing which method fits a problem can help develop discrimination between approaches. Begin with enough focused practice to understand each method before mixing them.',
                 'Elaborative questioning connects a new idea with existing knowledge by asking how and why it works. Simple explanations can expose gaps: if you cannot explain a term without repeating the definition, revisit a concrete example.'
             ]),
             ('Build a manageable routine', [
                 'Set a clear learning objective before starting, such as explaining three cell structures or solving two force problems. A specific objective makes it easier to choose a task and judge what progress looks like.',
                 'Try a short cycle: read one section, write notes from memory, answer a few questions, and revisit difficult items later. Take breaks when attention fades and adjust the length of sessions to the task and your needs.'
             ])
         ],
         takeaway='Use notes to organize ideas, quizzes to reveal gaps, and flashcards to practise recall. Check answers against the source rather than relying on how familiar a topic feels.',
         questions=['How does active recall differ from rereading?', 'Why might you revisit a difficult card sooner than an easy one?', 'What specific learning objective could guide your next study session?'])
]

def decorate(canvas, doc):
    width, height = A4
    canvas.saveState()
    canvas.setStrokeColor(colors.HexColor('#e5d9f7'))
    canvas.line(44, height - 46, width - 44, height - 46)
    canvas.setFont('Helvetica-Bold', 11)
    canvas.setFillColor(PURPLE)
    canvas.drawString(44, height - 33, 'EduFlow')
    canvas.setFont('Helvetica', 8)
    canvas.setFillColor(MUTED)
    canvas.drawRightString(width - 44, height - 33, 'SAMPLE STUDY GUIDE')
    canvas.line(44, 37, width - 44, 37)
    canvas.setFont('Helvetica', 8)
    canvas.drawString(44, 24, 'Original introductory study material | EduFlow')
    canvas.drawRightString(width - 44, 24, str(doc.page))
    canvas.restoreState()

metadata = []
renderer = shutil.which('pdftoppm')
if not renderer:
    raise RuntimeError('Poppler pdftoppm is required to generate PDF page previews.')
for guide in GUIDES:
    pdf_path = OUT / (guide['slug'] + '.pdf')
    flow = [Paragraph(guide['subject'] + ' / QUICK STUDY', LABEL), Paragraph(guide['title'], TITLE), Paragraph(guide['subtitle'], SUBTITLE)]
    for heading, paragraphs in guide['sections']:
        flow.append(Paragraph(heading, HEADING))
        flow.extend(Paragraph(p, BODY) for p in paragraphs)
    flow.append(Spacer(1, 7))
    box = Table([[Paragraph('<b>Keep this idea</b><br/>' + guide['takeaway'], BODY)]], colWidths=[A4[0] - 88])
    box.setStyle(TableStyle([('BACKGROUND', (0,0), (-1,-1), WASH), ('BOX',(0,0),(-1,-1),.5,colors.HexColor('#e4d7f6')),('LEFTPADDING',(0,0),(-1,-1),12),('RIGHTPADDING',(0,0),(-1,-1),12),('TOPPADDING',(0,0),(-1,-1),10),('BOTTOMPADDING',(0,0),(-1,-1),3)]))
    flow.append(box)
    flow.append(Paragraph('Pause and recall', HEADING))
    for q in guide['questions']:
        flow.append(Paragraph('- ' + q, BODY))
    SimpleDocTemplate(str(pdf_path), pagesize=A4, rightMargin=44, leftMargin=44, topMargin=67, bottomMargin=52, title=guide['title'], author='EduFlow', pageCompression=1).build(flow, onFirstPage=decorate, onLaterPages=decorate)
    reader = PdfReader(pdf_path)
    raw = '\n\n'.join(page.extract_text() for page in reader.pages)
    # PDF display lines are not paragraph boundaries. Rejoin wrapped lines while
    # preserving real headings and recall prompts for accessible text and study.
    headings = {guide['title'], guide['subtitle'], 'Keep this idea', 'Pause and recall'}
    headings.update(heading for heading, _ in guide['sections'])
    blocks, paragraph = [], []
    def flush():
        if paragraph:
            blocks.append(' '.join(paragraph))
            paragraph.clear()
    for line in raw.splitlines():
        line = line.strip()
        if not line or line == 'EduFlow SAMPLE STUDY GUIDE' or line == guide['subject'] + ' / QUICK STUDY' or re.match(r'^Original introductory study material \| EduFlow \d+$', line):
            continue
        if line in headings or line.startswith('- '):
            flush()
            blocks.append(line)
        else:
            paragraph.append(line)
    flush()
    extracted = '\n\n'.join(blocks)
    normalized_raw = ' '.join(raw.split())
    for _, paragraphs in guide['sections']:
        for paragraph_text in paragraphs:
            assert paragraph_text in normalized_raw, 'PDF text does not match the authored study content'
            assert paragraph_text in ' '.join(extracted.split()), 'Wrapped PDF paragraph was not reconstructed'
    assert len(extracted) > 1000, 'Sample PDF text was not extractable'
    subprocess.run([renderer, '-r', '135', '-png', str(pdf_path), str(OUT / guide['slug'])], check=True, capture_output=True)
    previews = sorted(OUT.glob(guide['slug'] + '-*.png'))
    assert len(previews) == len(reader.pages)
    metadata.append(dict(id=guide['id'], name=guide['name'], type='Sample PDF', revision=2,
                         pdfUrl='/samples/' + pdf_path.name, pages=['/samples/' + p.name for p in previews],
                         pageCount=len(reader.pages), text=extracted))
    print(f"{pdf_path}: {len(reader.pages)} pages; {len(extracted)} extracted characters")
(OUT / 'samples.json').write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding='utf-8')
