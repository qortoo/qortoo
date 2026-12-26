use super::*;
use std::{hint::black_box, time::Instant};

#[derive(Clone, Copy, Debug)]
enum Kind {
    Insert,
    Update,
    Delete,
    Get,
}

fn run(n: usize, b: usize, span: usize, gap: bool, kind: Kind) {
    let mut list = ListCrdt::default();
    let seed = timestamp(1, 1);
    let value = json(&format!(r#""{:062}""#, 1));
    let edit = json(&format!(r#""{:062}""#, 2));
    let insert = matches!(kind, Kind::Insert);
    let seed_count = if insert { n - span } else { n };
    execute(
        &mut list,
        &seed,
        Operation::new_list_insert(None, vec![value; seed_count]),
        Some(1),
    )
    .unwrap();
    let pos = n / 4;
    let pred = ElementId::new(&seed, (pos - 1) as u32);
    if insert && span > 0 {
        execute(
            &mut list,
            &timestamp(2, 3),
            Operation::new_list_insert(Some(pred.clone()), vec![edit.clone(); span]),
            Some(2),
        )
        .unwrap();
    }
    if gap {
        let removed = (pos + 1..pos + 1 + span)
            .chain(n - (n / 2 - span)..n)
            .map(|i| ElementId::new(&seed, i as u32))
            .collect();
        execute(
            &mut list,
            &timestamp(2, 3),
            Operation::new_list_delete(removed),
            Some(2),
        )
        .unwrap();
    }
    assert_eq!(list.nodes.iter().count(), n);
    let len = list.len();
    assert_eq!(len, if gap { n / 2 } else { n });
    let build = |l: &ListCrdt| {
        let ids = || l.visible_ids(pos, b).unwrap().cloned();
        match kind {
            Kind::Insert => Operation::new_list_insert(
                l.predecessor_id(pos).unwrap().cloned(),
                vec![edit.clone(); b],
            ),
            Kind::Update => {
                Operation::new_list_update(ids().map(|id| (id, edit.clone())).collect())
            }
            Kind::Delete => Operation::new_list_delete(ids().collect()),
            Kind::Get => unreachable!(),
        }
    };
    let ts = timestamp(3, 4);
    let mut remote = if matches!(kind, Kind::Get) {
        None
    } else {
        Some(build(&list))
    };
    if let Some(op) = &mut remote {
        op.set_lamport(if insert { 2 } else { 4 });
    }
    let context = remote
        .as_ref()
        .map(|op| OperationContext::try_new(op, ts.cuid(), Some(3)).unwrap());
    for round in 0..=10 {
        let mut totals = [0u128; 2];
        for rep in 0..128 {
            for i in 0..if context.is_some() { 2 } else { 1 } {
                let side = (i + rep) % 2;
                if matches!(kind, Kind::Get) {
                    let start = Instant::now();
                    if b == 1 {
                        let value = list
                            .visible_entries(black_box(pos), 1)
                            .unwrap()
                            .next()
                            .unwrap()
                            .1
                            .clone();
                        black_box(&value);
                        totals[0] += start.elapsed().as_nanos();
                        assert_ne!(value, edit);
                        continue;
                    }
                    let result: Vec<_> = list
                        .visible_entries(black_box(pos), b)
                        .unwrap()
                        .map(|(_, v)| v.clone())
                        .collect();
                    black_box(&result);
                    totals[0] += start.elapsed().as_nanos();
                    assert_eq!(result.len(), b);
                    continue;
                }
                let action = if side == 0 {
                    let start = Instant::now();
                    let mut op = build(black_box(&list));
                    op.set_lamport(4);
                    let ctx = OperationContext::try_new(&op, ts.cuid(), None).unwrap();
                    let result = list.apply_local(&ctx).unwrap();
                    black_box(&result);
                    totals[0] += start.elapsed().as_nanos();
                    result.into_parts().1
                } else {
                    let start = Instant::now();
                    let action = list
                        .apply_remote(black_box(context.as_ref().unwrap()))
                        .unwrap()
                        .unwrap();
                    black_box(&action);
                    totals[1] += start.elapsed().as_nanos();
                    action
                };
                match kind {
                    Kind::Insert => {
                        let actual = if side == 0 { pos } else { pos + span };
                        let id = list.visible_ids(actual, 1).unwrap().next().unwrap();
                        assert_eq!(
                            id,
                            &ElementId::new(&timestamp(3, if side == 0 { 4 } else { 2 }), 0)
                        );
                        assert_eq!(list.len(), len + b);
                    }
                    Kind::Delete => assert_eq!(list.len(), len - b),
                    Kind::Update => assert!(
                        list.visible_entries(pos, b)
                            .unwrap()
                            .all(|(_, v)| v == &edit)
                    ),
                    _ => unreachable!(),
                }
                list.apply_rollback(action).unwrap();
                assert_eq!(list.len(), len);
            }
        }
        if round > 0 {
            println!(
                "pair,{kind:?},{n},{len},{b},{span},{round},{},{}",
                totals[0], totals[1]
            );
        }
    }
    list.nodes.check_invariants();
}

#[test]
fn paired_complexity_probe() {
    for _ in 0..11 {
        let mut ticks = 0;
        for _ in 0..128 {
            let start = Instant::now();
            black_box(1);
            ticks += start.elapsed().as_nanos();
        }
        println!("timer,{ticks}");
    }
    for span in [0, 1, 16, 256, 1024, 4096] {
        run(8192, 1, span, false, Kind::Insert);
        for kind in [Kind::Get, Kind::Update, Kind::Delete] {
            run(8192, 16, span, true, kind);
        }
    }
    for kind in [Kind::Get, Kind::Insert, Kind::Update, Kind::Delete] {
        for n in [256, 1024, 4096, 16384, 65536] {
            run(n, 1, 0, false, kind);
        }
        for b in [2, 4, 16, 64, 256] {
            run(8192, b, 0, false, kind);
        }
    }
}
