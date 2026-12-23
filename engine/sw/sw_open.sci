function sw_open(what, varargin)
    // Asks the app to show one of its own panels in place of a desktop window.
    f = "";
    if size(varargin) > 0 then
        f = varargin(1);
        if type(f) <> 10 then
            sw_nowindow();
        end
        f = f(1);
    end
    if what == "edit" & f <> "" then
        p = fullpath(f);
        if strindex(p, "/home/user/work/") <> 1 | isdir(p) then
            error("Only files in your own folder can be opened in the editor.");
        end
        what = "new";
        if isfile(p) then
            what = "file";
        end
        f = part(p, 17:$);
    end
    sw_mark("open", what + ";" + f);
endfunction
