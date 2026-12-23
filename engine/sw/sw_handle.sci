function f = sw_handle(id)
    // The figure with this number, leaving the user's current figure as it was.
    if and(winsid() <> id) then
        error("This figure is closed.");
    end
    now = gcf();
    f = scf(id);
    if now.figure_id <> id then scf(now); end
endfunction
