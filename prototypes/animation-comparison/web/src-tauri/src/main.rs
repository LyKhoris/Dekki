fn main() {
 tauri::Builder::default().setup(|app| {
  let url = std::env::var("DEKKI_URL").expect("run through run.sh");
  tauri::WebviewWindowBuilder::new(app,"main",tauri::WebviewUrl::External(url.parse()?)).title("Dekki • React + Motion / Tauri").inner_size(1280.,800.).build()?;
  Ok(())
 }).run(tauri::generate_context!()).expect("native host");
}
