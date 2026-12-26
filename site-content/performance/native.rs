use qortoo::{Client, Datatype, LocalConnectivity};
use std::{collections::HashMap, hint::black_box, time::Instant};
const K: usize = 256;
fn client() -> Client {
    let c = LocalConnectivity::new_arc();
    c.set_realtime(false);
    let client = Client::builder("bench-collection", "bench-counter")
        .with_connectivity(c)
        .build()
        .unwrap();
    client.open().unwrap();
    client
}
fn timed<T>(args: &[T], mut f: impl FnMut(&T) -> Option<String>) -> (u128, Vec<Option<String>>) {
    let mut out = Vec::with_capacity(args.len());
    let t = Instant::now();
    for x in args {
        out.push(f(black_box(x)))
    }
    (t.elapsed().as_nanos(), out)
}
fn pair<T>(round: usize, a: impl FnOnce() -> T, b: impl FnOnce() -> T) -> (T, T) {
    if round % 2 == 0 {
        (a(), b())
    } else {
        let y = b();
        (a(), y)
    }
}
fn report(n: usize, round: usize, kind: &str, op: &str, pos: &str, a: u128, b: u128) {
    if round > 0 {
        println!("{kind},{n},{op},{pos},{round},{a},{b}")
    }
}
fn key(i: usize) -> String {
    format!("key-{i:06}")
}
fn main() {
    println!("type,n,op,position,round,sdk_ns_256,native_ns_256");
    let v = format!("v{:061}", 0);
    for n in [1024, 4096, 16384] {
        let seed: Vec<_> = (0..n).map(|i| format!("s{i:061}")).collect();
        for r in 0..=10 {
            for op in ["Insert", "Get", "Update", "Remove"] {
                let c = client();
                let m = c.create_datatype("map").build_map().unwrap();
                let mut h = HashMap::with_capacity(n + K);
                for (i, s) in seed.iter().enumerate() {
                    h.insert(key(i * 2), s.clone());
                }
                for (j, chunk) in seed.chunks(4096).enumerate() {
                    let values = chunk.to_vec();
                    m.transaction("seed", move |tx| {
                        for (i, s) in values.iter().enumerate() {
                            tx.put(&key(2 * (4096 * j + i)), s)?;
                        }
                        Ok(())
                    })
                    .unwrap();
                }
                m.sync().unwrap();
                let keys: Vec<_> = (0..K)
                    .map(|i| key(2 * (i * 7919 % n) + usize::from(op == "Insert")))
                    .collect();
                let ((a, x), (b, y)) = pair(
                    r,
                    || {
                        timed(&keys, |k| {
                            match op {
                                "Get" => m.get(k),
                                "Remove" => m.remove(k).unwrap(),
                                _ => m.put(k, &v).unwrap(),
                            }
                            .map(|z| z.deserialize().unwrap())
                        })
                    },
                    || {
                        timed(&keys, |k| match op {
                            "Get" => h.get(k).cloned(),
                            "Remove" => h.remove(k),
                            "Update" => Some(std::mem::replace(h.get_mut(k).unwrap(), v.clone())),
                            _ => h.insert(k.clone(), v.clone()),
                        })
                    },
                );
                assert_eq!(x, y);
                assert!(m.to_json().unwrap() == serde_json::to_value(&h).unwrap());
                report(n, r, "Map", op, "-", a, b);
            }
            for op in ["Insert", "Get", "Update", "Delete"] {
                for pos in ["front", "middle", "end"] {
                    let c = client();
                    let l = c.create_datatype("items").build_list().unwrap();
                    l.insert_many(0, &seed).unwrap();
                    l.sync().unwrap();
                    let mut vec = Vec::with_capacity(n + K);
                    vec.extend_from_slice(&seed);
                    let indices: Vec<_> = (0..K)
                        .map(|i| {
                            let end = match op {
                                "Insert" => n + i,
                                "Delete" => n - i - 1,
                                _ => n - 1,
                            };
                            match pos {
                                "front" => 0,
                                "middle" => end / 2,
                                _ => end,
                            }
                        })
                        .collect();
                    let ((a, x), (b, y)) = pair(
                        r,
                        || {
                            timed(&indices, |&i| {
                                match op {
                                    "Get" => Some(l.get(i).unwrap()),
                                    "Update" => Some(l.update(i, &v).unwrap()),
                                    "Delete" => Some(l.delete(i).unwrap()),
                                    _ => {
                                        l.insert(i, &v).unwrap();
                                        None
                                    }
                                }
                                .map(|z| z.deserialize().unwrap())
                            })
                        },
                        || {
                            timed(&indices, |&i| match op {
                                "Get" => Some(vec[i].clone()),
                                "Update" => Some(std::mem::replace(&mut vec[i], v.clone())),
                                "Delete" => Some(vec.remove(i)),
                                _ => {
                                    vec.insert(i, v.clone());
                                    None
                                }
                            })
                        },
                    );
                    assert_eq!(x, y);
                    assert!(l.to_json().unwrap() == serde_json::to_value(&vec).unwrap());
                    report(n, r, "List", op, pos, a, b);
                }
            }
        }
    }
}
