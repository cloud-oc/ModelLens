#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let web_mode = std::env::args().any(|arg| arg == "--web")
        || std::env::var_os("MODEL_LENS_WEB").is_some();

    if web_mode {
        model_lens_lib::run_web();
    } else {
        model_lens_lib::run();
    }
}
