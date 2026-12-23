mode(-1);
lines(0, 100);
swlib = lib("/opt/sw");
loadXcosLibs();
// These functions open desktop windows that nobody could see or close here.
sw__p = funcprot(); funcprot(0);
messagebox = sw_messagebox;
x_dialog = sw_nowindow; x_mdialog = sw_nowindow; x_choose = sw_nowindow; x_choose_modeless = sw_nowindow;
x_matrix = sw_nowindow; uigetfile = sw_nowindow; uiputfile = sw_nowindow; uigetdir = sw_nowindow;
uigetfont = sw_nowindow; uigetcolor = sw_nowindow; getcolor = sw_nowindow;
x_choices = sw_nowindow; rubberbox = sw_nowindow; wfir_gui = sw_nowindow; printfigure = sw_nowindow; toprint = sw_nowindow; printsetupbox = sw_nowindow;
// These have a matching panel in the app, so they open that.
function browsevar(), sw_open("vars"), endfunction
function filebrowser(), sw_open("files"), endfunction
function browsehistory(), sw_open("history"), endfunction
function preferences(varargin), sw_open("settings"), endfunction
function about(), sw_open("about"), endfunction
function doc(varargin), sw_open("help", varargin(:)), endfunction
function apropos(varargin), sw_open("search", varargin(:)), endfunction
function helpbrowser(varargin), sw_open("help"), endfunction
function editvar(varargin), sw_open("var", varargin(:)), endfunction
function edit(varargin), sw_open("edit", varargin(:)), endfunction
function scinotes(varargin), sw_open("edit", varargin(:)), endfunction
function xcos(varargin)
    if size(varargin) > 0 then sw_open("edit", varargin(:)); else sw_open("xcos"); end
endfunction
// The Xcos libraries are loaded above and protected, so asking for them again has nothing to do.
function loadXcosLibs(), endfunction
function loadScicosLibs(), endfunction
function playsnd(varargin)
    error("Sound cannot be played in this app. Save it with savewave() and download the file.");
endfunction
function demo_gui()
    error("The demonstrations window is not available in this app. The examples in the Help panel can be opened in the editor.");
endfunction
xclick = sw_nowindow; locate = sw_nowindow; xgetmouse = sw_nowindow;
funcprot(sw__p); clear sw__p;
// Private copies of the functions the helpers rely on, in case the user reuses one of these names.
sw__guard = ["type" "size" "string" "strcat" "list" "struct" "part" "typeof" "matrix" "length" "find" "real" "imag" "isreal" ..
    "msprintf" "mprintf" "evstr" "ascii" "min" "max" "prod" "ndims" "fieldnames" "winsid" "gcf" "scf" "error" "or" "and" "prompt" ..
    "toJSON" "fromJSON" "lasterror" "mode" "strsubst" "stripblanks" "whereis" "who_user" "getenv" "zeros" "disp" "completion" "mgetl"];
for sw__g = sw__guard
    execstr("sw__f_" + sw__g + " = " + sw__g + ";");
end
// Sessions have no network. This documented setting lets atomsInstall use package files instead of trying to download.
if atomsGetConfig("offline") <> "True" then
    execstr("atomsSetConfig(""offline"", ""True"");", "errcatch");
end
// Using a Scilab macro above left a copy of it here. Protecting those copies would make code such as
// gcf().color_map = jet(64) fail, so they are removed again.
for sw__g = [sw__guard "atomsGetConfig" "atomsSetConfig" "xmlGetValues"]
    execstr("if type(" + sw__g + ") == 13 then clear " + sw__g + "; end");
end
clear sw__g;
clear ans;
predef("all");
// Settings chosen in the app. A mistake in them must not stop Scilab from starting.
if isfile(SCIHOME + "/app.sce") then
    execstr("exec(SCIHOME + ""/app.sce"", -1)", "errcatch");
end
clear ans; // left behind by the commands above
sw_mark("ready", getversion());
