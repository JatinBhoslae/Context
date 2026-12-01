#!/usr/bin/env python3
"""Select a pre-review matched pilot from an existing CCB manifest without altering it."""
import argparse
import json
from pathlib import Path

METHODS = {'fresh', 'summary', 'transcript', 'contextos-full', 'contextos-focused', 'checkpoint'}


def pilot(manifest, responses, count):
    models = manifest['config']['models'][:2]
    if len(models) != 2 or len(set(models)) != 2:
        raise ValueError('Prepare the study with two distinct actual destination models.')
    groups = {}
    for prompt in manifest['prompts']:
        if not prompt['oversized']:
            groups.setdefault((prompt['fixtureId'], prompt['testId']), []).append(prompt)
    chosen = []
    dimensions = set()
    for key, rows in sorted(groups.items()):
        if len(rows) != 6 or {row['method'] for row in rows} != METHODS:
            continue
        dimension = rows[0]['dimension']
        if dimension in dimensions:
            continue
        chosen.append((key, rows))
        dimensions.add(dimension)
        if len(chosen) == count:
            break
    if len(chosen) < count:
        raise ValueError('Not enough eligible matched questions across distinct dimensions.')
    ids = {row['id'] for _, rows in chosen for row in rows}
    jobs = [row for row in responses if row['promptId'] in ids and row['model'] in models and row['trial'] == 1]
    if len(jobs) != count * 6 * 2 or len({(row['promptId'], row['model']) for row in jobs}) != len(jobs):
        raise ValueError('Missing or duplicated pilot job rows.')
    if any(row.get('responseText') or row.get('humanScore') is not None for row in responses):
        raise ValueError('Select the pilot before collecting or reviewing any responses.')
    return {'scope': 'Predeclared pilot only; no scores generated.', 'datasetSha256': manifest['datasetSha256'],
            'sourceRevision': manifest['sourceRevision'], 'models': models, 'trial': 1,
            'questions': [{'fixtureId': key[0], 'testId': key[1], 'dimension': rows[0]['dimension']} for key, rows in chosen],
            'jobs': [{'promptId': row['promptId'], 'promptSha256': row['promptSha256'], 'model': row['model'], 'trial': row['trial']} for row in jobs]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--study', type=Path, default=Path('benchmark-results'))
    parser.add_argument('--questions', type=int, default=4, choices=range(1, 9))
    args = parser.parse_args()
    result = pilot(json.loads((args.study / 'manifest.json').read_text()), json.loads((args.study / 'responses.json').read_text()), args.questions)
    with (args.study / 'pilot-plan.json').open('x') as output:
        json.dump(result, output, indent=2)
    print(f"Prepared {len(result['jobs'])} pilot jobs; no responses or scores changed.")


if __name__ == '__main__':
    main()
